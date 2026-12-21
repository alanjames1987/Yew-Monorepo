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
import { ApiClient, normalizeBaseUrl } from '../../_base/http';
import {
  IssuePage,
  IssueTrackerIntegration,
  parseProjectList,
  TrackerComment,
  TrackerIssue,
  TrackerPerson,
} from '../../_base/issue-tracker';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';

const PAGE_SIZE = 50;

interface GitLabUser {
  username: string;
  name: string;
}

interface GitLabIssue {
  iid: number;
  title: string;
  description: string | null;
  web_url: string;
  state: string;
  labels: string[];
  author: GitLabUser | null;
  assignees: GitLabUser[];
  created_at: string;
  updated_at: string;
  user_notes_count: number;
}

/** Syncing, comments and deletions are IssueTrackerIntegration's job. */
export class GitLabIssuesIntegration extends IssueTrackerIntegration {
  private client: ApiClient;
  private projects: string[];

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
    const serverUrl =
      stringValue(this.getCredentialWithManifestDefault('serverUrl')) ?? '';
    this.client = new ApiClient(
      'GitLab',
      `${normalizeBaseUrl(serverUrl)}/api/v4`,
      { 'PRIVATE-TOKEN': token },
    );
    this.projects = parseProjectList(credentials.projects);
  }

  protected async listProjects(): Promise<string[]> {
    const paths: string[] = [];
    // Also corrects upper and lower case, and fails for a wrong name
    for (const project of this.projects) {
      const result = await this.client.getJson<{ path_with_namespace: string }>(
        projectPath(project),
      );
      paths.push(result.path_with_namespace);
    }
    if (this.projects.length > 0) {
      return paths;
    }

    let hasMore = true;
    for (let page = 1; hasMore; page++) {
      const projects = await this.client.getJson<
        { path_with_namespace: string }[]
      >('/projects', {
        membership: 'true',
        simple: 'true',
        with_issues_enabled: 'true',
        order_by: 'id',
        per_page: PAGE_SIZE,
        page,
      });
      paths.push(
        ...projects.map((project) => {
          return project.path_with_namespace;
        }),
      );
      hasMore = projects.length === PAGE_SIZE;
    }
    return paths;
  }

  protected async listIssues(
    project: string,
    page: number,
    since?: string,
  ): Promise<IssuePage> {
    const issues = await this.client.getJson<GitLabIssue[]>(
      `${projectPath(project)}/issues`,
      {
        scope: 'all',
        order_by: 'created_at',
        sort: 'asc',
        per_page: PAGE_SIZE,
        page,
        updated_after: since,
      },
    );
    return {
      issues: issues.map(toTrackerIssue),
      hasMore: issues.length === PAGE_SIZE,
    };
  }

  protected async listComments(
    project: string,
    issue: TrackerIssue,
  ): Promise<TrackerComment[]> {
    const comments: TrackerComment[] = [];
    let hasMore = true;
    for (let page = 1; hasMore; page++) {
      const notes = await this.client.getJson<
        { author: GitLabUser | null; body: string; system: boolean }[]
      >(`${projectPath(project)}/issues/${issue.number}/notes`, {
        sort: 'asc',
        per_page: PAGE_SIZE,
        page,
      });
      notes.forEach(({ author, body, system }) => {
        // System notes are events, such as "changed the description"
        if (!system) {
          comments.push({ author: toPerson(author), body });
        }
      });
      hasMore = notes.length === PAGE_SIZE;
    }
    return comments;
  }
}

function projectPath(project: string): string {
  return `/projects/${encodeURIComponent(project)}`;
}

function toTrackerIssue(issue: GitLabIssue): TrackerIssue {
  return {
    number: issue.iid,
    title: issue.title,
    body: issue.description ?? '',
    url: issue.web_url,
    state: issue.state,
    labels: issue.labels,
    author: toPerson(issue.author),
    assignees: issue.assignees.map(toPerson),
    createdAt: issue.created_at,
    updatedAt: issue.updated_at,
    hasComments: issue.user_notes_count > 0,
  };
}

function toPerson(user: GitLabUser | null): TrackerPerson | null {
  return user && { username: user.username, name: user.name };
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: GitLabIssuesIntegration,
  };
};
