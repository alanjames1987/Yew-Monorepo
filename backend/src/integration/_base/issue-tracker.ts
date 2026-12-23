import type { IntegrationManifest } from '../../common/integration-loader/integration-loader.service';
import { MAX_FILE_TEXT_LENGTH } from '../../common/file-text/extract-file-text';
import { ApiError } from './http';
import { issueTrackerLogs } from './issue-tracker.log';
import {
  BaseContent,
  BaseIntegration,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
  ContentExistenceChecker,
  contentStateMetadata,
  ContentStateReader,
  CredentialRefresher,
  Identity,
  IdentityRole,
  IntegrationCredentials,
  IntegrationLogger,
  KnownExternalIdsReader,
  reservedCredential,
} from './main';

// Deleted and moved issues are only noticed by listing every issue
const FULL_LIST_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
// The server's clock and ours can differ a little
const CLOCK_MARGIN_MS = 5 * 60 * 1000;

/** A person as the tracker names them. */
export interface TrackerPerson {
  username?: string | null;
  name?: string | null;
  email?: string | null;
}

export interface TrackerIssue {
  number: number | string; // Unique in its project
  // What people call it, such as `APP-12`. `<project>#<number>` when not set.
  reference?: string;
  title: string;
  body: string;
  url: string;
  state: string;
  labels: string[];
  author?: TrackerPerson | null;
  assignees: TrackerPerson[];
  createdAt: string;
  updatedAt: string;
  hasComments: boolean;
}

export interface TrackerComment {
  author?: TrackerPerson | null;
  body: string;
}

export interface IssuePage {
  issues: TrackerIssue[];
  hasMore: boolean;
  // For a service that pages with a token instead of a number
  nextPageToken?: string;
  // Issues the service lists as deleted, by number
  deleted?: (number | string)[];
}

export type IssueTrackerTaskType =
  'start' | 'listIssues' | 'removeMissingIssues';

export interface IssueTrackerTaskPayload {
  project?: string;
  page?: number;
  pageToken?: string;
  startedAt?: string; // When this sync began
  since?: string; // Only issues updated after this. Not set: every issue.
  // Listing every issue: the saved issues' numbers not listed yet. Those
  // left after the last page are removed.
  unseen?: string[];
}

export class IssueTrackerTask extends BaseTask<IssueTrackerTaskPayload> {
  type: IssueTrackerTaskType;

  constructor(
    type: IssueTrackerTaskType,
    payload: IssueTrackerTaskPayload = {},
  ) {
    super({ type, payload });
    this.type = type;
  }
}

/** Kept in sync_state per project, under `project:<project>`. */
interface ProjectState {
  syncedAt: string;
  listedAt: string; // When every issue was last listed
}

export class IssueTrackerTaskResult extends BaseTaskResult {
  output: BaseTaskOutput[];
  tasks: IssueTrackerTask[];
  syncState?: Record<string, ProjectState | null>;

  constructor(config: Partial<IssueTrackerTaskResult> = {}) {
    super();
    this.output = config.output || [];
    this.tasks = config.tasks || [];
    if (config.syncState) {
      this.syncState = config.syncState;
    }
  }
}

export interface TrackerRawIssue {
  project: string;
  issue: TrackerIssue;
  comments: TrackerComment[];
}

/**
 * An integration for issues that belong to projects (GitHub, GitLab, Gitea).
 * One issue with its comments is one result. A subclass only says how to
 * list projects, issues and comments.
 *
 * The external id is `<domain>:<project>#<number>`.
 */
export abstract class IssueTrackerIntegration extends BaseIntegration {
  private readonly domain: string;
  private readonly syncState: Record<string, unknown>;

  constructor(
    credentials: IntegrationCredentials,
    contentExists?: ContentExistenceChecker,
    credentialService?: CredentialRefresher,
    userIntegrationId?: string,
    logger?: IntegrationLogger,
    contentStateReader?: ContentStateReader,
    manifest?: Partial<IntegrationManifest>,
    knownExternalIdsReader?: KnownExternalIdsReader,
  ) {
    super(
      credentials,
      contentExists,
      credentialService,
      userIntegrationId,
      logger,
      contentStateReader,
      manifest,
      knownExternalIdsReader,
    );
    this.domain = manifest.domain;
    this.syncState = reservedCredential(credentials, '__syncState');
  }

  /**
   * The names of the projects to index, such as `owner/repository`. Saved
   * issues of any other project are removed. With skipMissing, a named
   * project the service says doesn't exist is left out instead of failing
   * (see namedProjects).
   */
  protected abstract listProjects(skipMissing?: boolean): Promise<string[]>;

  /**
   * The names the service gives the projects the user named, which also
   * corrects upper and lower case. One it answers 404 for fails, so a wrong
   * name is shown when the integration is checked. While syncing
   * (skipMissing) it's left out instead: it was deleted, or can't be seen any
   * more, so its saved issues are removed like those of a project taken off
   * the list. Any other error still fails.
   */
  protected async namedProjects(
    projects: string[],
    skipMissing: boolean,
    resolve: (project: string) => Promise<string>,
  ): Promise<string[]> {
    const names: string[] = [];
    for (const project of projects) {
      try {
        names.push(await resolve(project));
      } catch (error) {
        if (
          !skipMissing ||
          !(error instanceof ApiError) ||
          error.status !== 404
        ) {
          throw error;
        }
        this.logger?.warnWithContext(
          issueTrackerLogs.projectNotFound.replace({ project }),
          this.logContext('namedProjects'),
        );
      }
    }
    return names;
  }

  /**
   * One page of issues, counted from 1. In an order that doesn't change
   * while the pages are read, so by creation (oldest or newest first) and
   * not by last update.
   */
  protected abstract listIssues(
    project: string,
    page: number,
    since?: string,
    pageToken?: string,
  ): Promise<IssuePage>;

  protected abstract listComments(
    project: string,
    issue: TrackerIssue,
  ): Promise<TrackerComment[]>;

  public async validateAuthentication(): Promise<boolean> {
    try {
      await this.listProjects();
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger?.errorWithContext(
        issueTrackerLogs.authenticationValidationFailed.replace({
          error: message,
        }),
        error instanceof Error ? error.stack || '' : message,
        this.logContext('validateAuthentication'),
      );
      return false;
    }
  }

  public async runTask(
    task: IssueTrackerTask,
  ): Promise<IssueTrackerTaskResult> {
    this.logger?.logWithContext(
      issueTrackerLogs.taskReceived.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    if (task.type === 'start') {
      return this.start();
    }
    if (task.type === 'listIssues') {
      return this.handleListIssues(task.payload);
    }
    // Queued by an earlier version, which listed everything a second time
    if (task.type === 'removeMissingIssues') {
      return this.removeMissingIssues(task.payload.project);
    }
    this.logger?.warnWithContext(
      issueTrackerLogs.taskTypeUnknown.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    return new IssueTrackerTaskResult();
  }

  public toContent(raw: TrackerRawIssue): BaseContent {
    const { project, issue, comments } = raw;
    const text = [
      issue.body,
      ...comments.map((comment) => {
        const author = comment.author?.name || comment.author?.username;
        return author ? `${author}: ${comment.body}` : comment.body;
      }),
    ]
      .filter(Boolean)
      .join('\n\n');

    return {
      title: issue.title,
      body: text.slice(0, MAX_FILE_TEXT_LENGTH),
      source: issue.url,
      metadata: {
        project,
        number: issue.number,
        reference: issue.reference ?? `${project}#${issue.number}`,
        state: issue.state,
        labels: issue.labels,
        createdDate: issue.createdAt,
        modifiedDate: issue.updatedAt,
        commentCount: comments.length,
        // Who opened it and who it's assigned to, by name and username, so
        // they can be searched for. Comment authors are in the body
        people: [
          ...new Set(
            [issue.author, ...issue.assignees].flatMap((person) => {
              return [person?.name, person?.username].filter(Boolean);
            }),
          ),
        ],
      },
      identities: uniqueIdentities([
        ...identitiesOf(issue.author, 'sender'),
        ...[
          ...issue.assignees,
          ...comments.map((comment) => {
            return comment.author;
          }),
        ].flatMap((person) => {
          return identitiesOf(person, 'participant');
        }),
      ]),
    };
  }

  /**
   * Adds the reference, labels and people, so `app#12` and whoever opened or
   * is assigned an issue can be searched for.
   */
  public toSearchableText(content: BaseContent): string {
    const { reference, labels, people } = content.metadata;
    return [
      super.toSearchableText(content),
      reference,
      ...(labels as string[]),
      ...((people as string[] | undefined) ?? []),
    ].join(' ');
  }

  private async start(): Promise<IssueTrackerTaskResult> {
    const now = Date.now();
    const startedAt = new Date(now).toISOString();
    const projects = await this.listProjects(true);

    const tasks = projects.map((project) => {
      const state = this.syncState[`project:${project}`] as ProjectState | null;
      const isRecent =
        state && now - Date.parse(state.listedAt) < FULL_LIST_INTERVAL_MS;
      const since =
        isRecent && !this.forceRefetch
          ? new Date(Date.parse(state.syncedAt) - CLOCK_MARGIN_MS).toISOString()
          : undefined;
      return new IssueTrackerTask('listIssues', {
        project,
        page: 1,
        startedAt,
        since,
      });
    });

    // Projects that were deleted, or are no longer chosen
    const output: BaseTaskOutput[] = [];
    const syncState: Record<string, null> = {};
    for (const [key, state] of Object.entries(this.syncState)) {
      const project = key.replace(/^project:/, '');
      if (state && key !== project && !projects.includes(project)) {
        output.push(
          ...deletions(
            await this.getKnownExternalIds(this.externalId(project, '')),
          ),
        );
        syncState[key] = null;
      }
    }
    return new IssueTrackerTaskResult({ output, tasks, syncState });
  }

  private async handleListIssues(
    payload: IssueTrackerTaskPayload,
  ): Promise<IssueTrackerTaskResult> {
    const { project, page, startedAt, since, pageToken } = payload;
    const prefix = this.externalId(project, '');
    // Read on the first page, so an issue created during the listing can't
    // be taken for a removed one. A listing that began before this was
    // tracked removes nothing.
    const isFirstPage = page === 1 && !pageToken;
    const tracksRemovals =
      !since && (payload.unseen !== undefined || isFirstPage);
    const unseen = new Set(
      !tracksRemovals
        ? []
        : (payload.unseen ??
            [...(await this.getKnownExternalIds(prefix))].map((id) => {
              return id.slice(prefix.length);
            })),
    );
    const { issues, hasMore, nextPageToken, deleted } = await this.listIssues(
      project,
      page,
      since,
      pageToken,
    );
    issues.forEach((issue) => {
      unseen.delete(String(issue.number));
    });
    const savedStates = await this.getContentState(
      issues.map((issue) => {
        return this.externalId(project, issue.number);
      }),
    );
    const changedIssues = issues.filter((issue) => {
      const saved = savedStates.get(this.externalId(project, issue.number));
      return (
        !saved ||
        this.forceRefetch ||
        contentStateMetadata(saved).modifiedDate !== issue.updatedAt
      );
    });
    this.logger?.logWithContext(
      issueTrackerLogs.issuesListed.replace({
        page,
        project,
        issueCount: issues.length,
        changedCount: changedIssues.length,
      }),
      this.logContext('handleListIssues'),
    );

    const output: BaseTaskOutput[] = deletions(
      (deleted ?? []).map((number) => {
        return prefix + number;
      }),
    );
    (deleted ?? []).forEach((number) => {
      unseen.delete(String(number));
    });
    // One at a time: these services block clients that send many at once
    for (const issue of changedIssues) {
      output.push(await this.readIssue(project, issue));
    }

    if (hasMore) {
      return new IssueTrackerTaskResult({
        output,
        tasks: [
          new IssueTrackerTask('listIssues', {
            ...payload,
            page: page + 1,
            pageToken: nextPageToken,
            ...(tracksRemovals ? { unseen: [...unseen] } : {}),
          }),
        ],
      });
    }
    if (tracksRemovals) {
      this.logger?.logWithContext(
        issueTrackerLogs.missingIssuesRemoved.replace({
          deletedCount: unseen.size,
          project,
        }),
        this.logContext('handleListIssues'),
      );
      output.push(
        ...deletions(
          new Set(
            [...unseen].map((number) => {
              return prefix + number;
            }),
          ),
        ),
      );
    }
    const state = this.syncState[`project:${project}`] as ProjectState | null;
    return new IssueTrackerTaskResult({
      output,
      syncState: {
        [`project:${project}`]: {
          syncedAt: startedAt,
          // Without a date, the next sync lists everything
          listedAt: since ? state?.listedAt : startedAt,
        },
      },
    });
  }

  private async readIssue(
    project: string,
    issue: TrackerIssue,
  ): Promise<BaseTaskOutput> {
    const comments = issue.hasComments
      ? await this.listComments(project, issue)
      : [];
    const content = this.toContent({ project, issue, comments });
    return new BaseTaskOutput({
      code: 200,
      id: this.externalId(project, issue.number),
      timestamp: new Date(issue.updatedAt),
      content,
      searchableText: this.toSearchableText(content),
    });
  }

  private async removeMissingIssues(
    project: string,
  ): Promise<IssueTrackerTaskResult> {
    const missingIds = await this.getKnownExternalIds(
      this.externalId(project, ''),
    );
    let hasMore = true;
    let pageToken: string | undefined;
    for (let page = 1; hasMore && missingIds.size > 0; page++) {
      const result = await this.listIssues(project, page, undefined, pageToken);
      result.issues.forEach((issue) => {
        missingIds.delete(this.externalId(project, issue.number));
      });
      ({ hasMore, nextPageToken: pageToken } = result);
    }

    this.logger?.logWithContext(
      issueTrackerLogs.missingIssuesRemoved.replace({
        deletedCount: missingIds.size,
        project,
      }),
      this.logContext('removeMissingIssues'),
    );
    return new IssueTrackerTaskResult({ output: deletions(missingIds) });
  }

  private externalId(project: string, number: number | string): string {
    return `${this.domain}:${project}#${number}`;
  }

  private logContext(method: string) {
    return {
      module: this.constructor.name,
      method,
      userIntegrationId: this.userIntegrationId,
    };
  }
}

/** `owner/app, owner/site` as a list. Empty when nothing was entered. */
export function parseProjectList(value: unknown): string[] {
  return String(value ?? '')
    .split(',')
    .map((project) => {
      return project.trim().replace(/^\/+|\/+$/g, '');
    })
    .filter(Boolean);
}

function deletions(ids: Iterable<string>): BaseTaskOutput[] {
  return [...ids].map((id) => {
    return new BaseTaskOutput({ code: 200, id, deleted: true });
  });
}

function identitiesOf(
  person: TrackerPerson | null | undefined,
  role: IdentityRole,
): Identity[] {
  // Gitea makes up a noreply address for people who hide theirs
  const email = person?.email?.includes('noreply') ? null : person?.email;
  return [email, person?.name, person?.username]
    .filter(Boolean)
    .map((value) => {
      return { value: value.toLowerCase(), role };
    });
}

function uniqueIdentities(identities: Identity[]): Identity[] {
  const byKey = new Map(
    identities.map((identity) => {
      return [`${identity.role}:${identity.value}`, identity];
    }),
  );
  return [...byKey.values()];
}
