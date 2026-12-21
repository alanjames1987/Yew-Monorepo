import manifest from '../manifest.json';

import {
  ContentExistenceChecker,
  ContentStateReader,
  CredentialRefresher,
  IntegrationCredentials,
  IntegrationLogger,
  KnownExternalIdsReader,
  stringValue,
} from '../../_base/main';
import { ApiClient } from '../../_base/http';
import {
  IssuePage,
  IssueTrackerIntegration,
  TrackerComment,
  TrackerIssue,
  TrackerPerson,
} from '../../_base/issue-tracker';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';

const PAGE_SIZE = 100;
const TASK_FIELDS = [
  'name',
  'notes',
  'completed',
  'permalink_url',
  'created_at',
  'modified_at',
  'created_by.name',
  'created_by.email',
  'assignee.name',
  'assignee.email',
  'tags.name',
].join(',');

interface AsanaUser {
  name?: string;
  email?: string;
}

interface AsanaTask {
  gid: string;
  name: string;
  notes?: string;
  completed: boolean;
  permalink_url: string;
  created_at: string;
  modified_at: string;
  created_by?: AsanaUser | null;
  assignee?: AsanaUser | null;
  tags?: { name: string }[];
}

interface Page<T> {
  data: T[];
  next_page: { offset: string } | null;
}

/**
 * The project in each id is its gid, which stays the same when it's renamed.
 * Syncing, comments and deletions are IssueTrackerIntegration's job.
 */
export class AsanaIntegration extends IssueTrackerIntegration {
  private client: ApiClient;
  private chosenProjects: string[];
  // Names by gid, for the task's reference
  private projectNames = new Map<string, string>();

  constructor(
    credentials: IntegrationCredentials,
    contentExists?: ContentExistenceChecker,
    credentialService?: CredentialRefresher,
    userIntegrationId?: string,
    logger?: IntegrationLogger,
    contentStateReader?: ContentStateReader,
    integrationManifest?: Partial<IntegrationManifest>,
    knownExternalIdsReader?: KnownExternalIdsReader,
  ) {
    super(
      credentials,
      contentExists,
      credentialService,
      userIntegrationId,
      logger,
      contentStateReader,
      integrationManifest ?? (manifest as IntegrationManifest),
      knownExternalIdsReader,
    );
    const token = (stringValue(credentials.apiToken) ?? '').trim();
    this.client = new ApiClient('Asana', 'https://app.asana.com/api/1.0', {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    });
    this.chosenProjects = String(credentials.projects ?? '')
      .split(',')
      .map((name) => {
        return name.trim().toLowerCase();
      })
      .filter(Boolean);
  }

  protected async listProjects(): Promise<string[]> {
    const workspaces = await this.listAll<{ gid: string }>('/workspaces', {});
    const projects: { gid: string; name: string }[] = [];
    for (const workspace of workspaces) {
      projects.push(
        ...(await this.listAll<{ gid: string; name: string }>('/projects', {
          workspace: workspace.gid,
          archived: 'false',
          opt_fields: 'name',
        })),
      );
    }

    const chosen = projects.filter((project) => {
      return (
        this.chosenProjects.length === 0 ||
        this.chosenProjects.includes(project.name.toLowerCase()) ||
        this.chosenProjects.includes(project.gid)
      );
    });
    const missing = this.chosenProjects.filter((name) => {
      return !chosen.some((project) => {
        return [project.name.toLowerCase(), project.gid].includes(name);
      });
    });
    if (missing.length > 0) {
      throw new Error(
        `Asana has no project ${missing.join(', ')}, or you can't see it`,
      );
    }
    chosen.forEach((project) => {
      this.projectNames.set(project.gid, project.name);
    });
    return chosen.map((project) => {
      return project.gid;
    });
  }

  protected async listIssues(
    project: string,
    _page: number,
    since?: string,
    pageToken?: string,
  ): Promise<IssuePage> {
    const projectName = await this.projectName(project);
    const page = await this.client.getJson<Page<AsanaTask>>('/tasks', {
      project,
      modified_since: since,
      opt_fields: TASK_FIELDS,
      limit: PAGE_SIZE,
      offset: pageToken,
    });
    return {
      issues: page.data.map((task) => {
        return toTrackerIssue(projectName, task);
      }),
      hasMore: Boolean(page.next_page),
      nextPageToken: page.next_page?.offset,
    };
  }

  /**
   * Asana doesn't say how many comments a task has, so they're always read.
   * Its "stories" are also events, such as "Ada completed this task".
   */
  protected async listComments(
    _project: string,
    issue: TrackerIssue,
  ): Promise<TrackerComment[]> {
    const stories = await this.listAll<{
      type: string;
      text: string;
      created_by?: AsanaUser;
    }>(`/tasks/${issue.number}/stories`, {
      opt_fields: 'type,text,created_by.name,created_by.email',
    });
    return stories
      .filter((story) => {
        return story.type === 'comment' && story.text;
      })
      .map((story) => {
        return { author: toPerson(story.created_by), body: story.text };
      });
  }

  /** Each task runs on its own, so the name may need reading again. */
  private async projectName(project: string): Promise<string> {
    if (!this.projectNames.has(project)) {
      const { data } = await this.client.getJson<{ data: { name: string } }>(
        `/projects/${project}`,
        { opt_fields: 'name' },
      );
      this.projectNames.set(project, data.name);
    }
    return this.projectNames.get(project);
  }

  private async listAll<T>(
    path: string,
    query: Record<string, string>,
  ): Promise<T[]> {
    const items: T[] = [];
    let offset: string | undefined;
    do {
      const page = await this.client.getJson<Page<T>>(path, {
        ...query,
        limit: PAGE_SIZE,
        offset,
      });
      items.push(...page.data);
      offset = page.next_page?.offset;
    } while (offset);
    return items;
  }
}

function toTrackerIssue(projectName: string, task: AsanaTask): TrackerIssue {
  return {
    number: task.gid,
    // The project's name, so its tasks can be searched for by it
    reference: projectName,
    title: task.name,
    body: task.notes ?? '',
    url: task.permalink_url,
    state: task.completed ? 'completed' : 'open',
    labels: (task.tags ?? []).map((tag) => {
      return tag.name;
    }),
    author: toPerson(task.created_by),
    assignees: task.assignee ? [toPerson(task.assignee)] : [],
    createdAt: task.created_at,
    updatedAt: task.modified_at,
    hasComments: true,
  };
}

function toPerson(user: AsanaUser | null | undefined): TrackerPerson | null {
  return user?.name ? { name: user.name, email: user.email } : null;
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: AsanaIntegration,
  };
};
