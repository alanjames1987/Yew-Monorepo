import manifest from '../manifest.json';

import {
  ContentExistenceChecker,
  ContentStateReader,
  CredentialRefresher,
  IntegrationCredentials,
  IntegrationLogger,
  KnownExternalIdsReader,
} from '../../_base/main';
import { ApiClient } from '../../_base/http';
import { atlassianClient } from '../../_base/atlassian';
import {
  IssuePage,
  IssueTrackerIntegration,
  parseProjectList,
  TrackerComment,
  TrackerIssue,
  TrackerPerson,
} from '../../_base/issue-tracker';
import { htmlToText } from '../../../common/html-text/html-to-text';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';

const PAGE_SIZE = 50; // With rendered fields, Jira may return fewer anyway
const PROJECT_PAGE_SIZE = 50;
const COMMENT_PAGE_SIZE = 100;
// Jira renders only the fields asked for, so description has to be here for
// renderedFields to have it
const FIELDS =
  'summary,description,status,labels,reporter,assignee,created,updated,comment';

interface JiraUser {
  displayName?: string;
  emailAddress?: string;
}

interface JiraIssue {
  key: string; // Such as APP-12
  fields: {
    summary: string;
    status?: { name: string };
    labels?: string[];
    reporter?: JiraUser | null;
    assignee?: JiraUser | null;
    created: string;
    updated: string;
    comment?: { total: number };
  };
  // HTML, because the plain fields are in Atlassian Document Format
  renderedFields?: { description?: string | null };
}

/** Syncing, comments and deletions are IssueTrackerIntegration's job. */
export class JiraIntegration extends IssueTrackerIntegration {
  private client: ApiClient;
  private siteUrl: string;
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
    ({ client: this.client, siteUrl: this.siteUrl } = atlassianClient(
      'Jira',
      credentials,
      '/rest/api/3',
    ));
    this.projects = parseProjectList(credentials.projects).map((key) => {
      return key.toUpperCase();
    });
  }

  protected async listProjects(): Promise<string[]> {
    const keys: string[] = [];
    let isLast = false;
    // By what came back, since Jira may send fewer than it was asked for
    for (let startAt = 0; !isLast; startAt = keys.length) {
      const page = await this.client.getJson<{
        values: { key: string }[];
        isLast: boolean;
      }>('/project/search', {
        startAt,
        maxResults: PROJECT_PAGE_SIZE,
        keys: this.projects.length > 0 ? this.projects.join(',') : undefined,
      });
      keys.push(
        ...page.values.map(({ key }) => {
          return key;
        }),
      );
      isLast = page.isLast || page.values.length === 0;
    }

    const missing = this.projects.filter((key) => {
      return !keys.includes(key);
    });
    if (missing.length > 0) {
      throw new Error(
        `Jira has no project ${missing.join(', ')}, or you can't see it`,
      );
    }
    return keys;
  }

  protected async listIssues(
    project: string,
    _page: number,
    since?: string,
    pageToken?: string,
  ): Promise<IssuePage> {
    const result = await this.client.getJson<{
      issues: JiraIssue[];
      nextPageToken?: string | null;
    }>('/search/jql', {
      jql: issueQuery(project, since),
      fields: FIELDS,
      expand: 'renderedFields',
      maxResults: PAGE_SIZE,
      nextPageToken: pageToken,
    });
    return {
      issues: result.issues.map((issue) => {
        return this.toTrackerIssue(issue);
      }),
      hasMore: Boolean(result.nextPageToken),
      nextPageToken: result.nextPageToken ?? undefined,
    };
  }

  protected async listComments(
    _project: string,
    issue: TrackerIssue,
  ): Promise<TrackerComment[]> {
    const comments: TrackerComment[] = [];
    let total = Infinity;
    for (let startAt = 0; startAt < total; startAt += COMMENT_PAGE_SIZE) {
      const page = await this.client.getJson<{
        comments: { author?: JiraUser; renderedBody?: string }[];
        total: number;
      }>(`/issue/${issue.reference}/comment`, {
        startAt,
        maxResults: COMMENT_PAGE_SIZE,
        orderBy: 'created',
        expand: 'renderedBody',
      });
      comments.push(
        ...page.comments.map((comment) => {
          return {
            author: toPerson(comment.author),
            body: htmlToText(comment.renderedBody),
          };
        }),
      );
      total = page.comments.length > 0 ? page.total : 0;
    }
    return comments;
  }

  private toTrackerIssue(issue: JiraIssue): TrackerIssue {
    const { fields } = issue;
    return {
      number: issue.key.split('-').at(-1),
      reference: issue.key,
      title: fields.summary,
      body: htmlToText(issue.renderedFields?.description ?? ''),
      url: `${this.siteUrl}/browse/${issue.key}`,
      state: fields.status?.name ?? '',
      labels: fields.labels ?? [],
      author: toPerson(fields.reporter),
      assignees: fields.assignee ? [toPerson(fields.assignee)] : [],
      createdAt: fields.created,
      updatedAt: fields.updated,
      hasComments: (fields.comment?.total ?? 0) > 0,
    };
  }
}

/**
 * JQL compares dates in the user's own time zone, so "updated since" is
 * written as minutes ago, which has none.
 */
function issueQuery(project: string, since?: string): string {
  const conditions = [`project = "${project}"`];
  if (since) {
    const minutes = Math.ceil((Date.now() - Date.parse(since)) / 60000) + 1;
    conditions.push(`updated >= -${minutes}m`);
  }
  // By creation, so the pages don't shift when an issue is updated
  return `${conditions.join(' AND ')} ORDER BY created ASC`;
}

function toPerson(user: JiraUser | null | undefined): TrackerPerson | null {
  return user ? { name: user.displayName, email: user.emailAddress } : null;
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: JiraIntegration,
  };
};
