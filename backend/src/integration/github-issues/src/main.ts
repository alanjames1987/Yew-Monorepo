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

const COMMENT_PAGE_SIZE = 100;

interface GitHubRepository {
  full_name: string;
  has_issues: boolean;
}

interface GitHubUser {
  login: string;
}

interface GitHubIssue {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  state: string;
  labels: { name: string }[];
  user: GitHubUser | null;
  assignees: GitHubUser[] | null;
  created_at: string;
  updated_at: string;
  comments: number;
  pull_request?: object; // GitHub lists pull requests as issues
}

/** Syncing, comments and deletions are IssueTrackerIntegration's job. */
export class GitHubIssuesIntegration extends IssueTrackerIntegration {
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
    const serverUrl = (stringValue(credentials.serverUrl) ?? '').trim();
    this.client = new ApiClient(
      'GitHub',
      serverUrl
        ? `${normalizeBaseUrl(serverUrl)}/api/v3`
        : 'https://api.github.com',
      {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    );
    this.projects = parseProjectList(credentials.projects);
  }

  protected async listProjects(): Promise<string[]> {
    const names: string[] = [];
    // Also corrects upper and lower case, and fails for a wrong name
    for (const project of this.projects) {
      const repository = await this.client.getJson<GitHubRepository>(
        `/repos/${project}`,
      );
      names.push(repository.full_name);
    }
    if (this.projects.length > 0) {
      return names;
    }

    let hasMore = true;
    for (let page = 1; hasMore; page++) {
      const repositories = await this.client.getJson<GitHubRepository[]>(
        '/user/repos',
        { per_page: PAGE_SIZE, page },
      );
      repositories.forEach((repository) => {
        if (repository.has_issues) {
          names.push(repository.full_name);
        }
      });
      hasMore = repositories.length > 0;
    }
    return names;
  }

  protected async listIssues(
    project: string,
    page: number,
    since?: string,
  ): Promise<IssuePage> {
    const issues = await this.client.getJson<GitHubIssue[]>(
      `/repos/${project}/issues`,
      {
        state: 'all',
        sort: 'created',
        direction: 'asc',
        per_page: PAGE_SIZE,
        page,
        since,
      },
    );
    return {
      issues: issues
        .filter((issue) => {
          return !issue.pull_request;
        })
        .map(toTrackerIssue),
      // The server can use a smaller page size than we ask for
      hasMore: issues.length > 0,
    };
  }

  protected async listComments(
    project: string,
    issue: TrackerIssue,
  ): Promise<TrackerComment[]> {
    const comments: TrackerComment[] = [];
    let hasMore = true;
    for (let page = 1; hasMore; page++) {
      const results = await this.client.getJson<
        { user: GitHubUser | null; body: string }[]
      >(`/repos/${project}/issues/${issue.number}/comments`, {
        per_page: COMMENT_PAGE_SIZE,
        page,
      });
      comments.push(
        ...results.map(({ user, body }) => {
          return { author: toPerson(user), body };
        }),
      );
      hasMore = results.length === COMMENT_PAGE_SIZE;
    }
    return comments;
  }
}

function toTrackerIssue(issue: GitHubIssue): TrackerIssue {
  return {
    number: issue.number,
    title: issue.title,
    body: issue.body ?? '',
    url: issue.html_url,
    state: issue.state,
    labels: (issue.labels ?? []).map((label) => {
      return label.name;
    }),
    author: toPerson(issue.user),
    assignees: (issue.assignees ?? []).map(toPerson),
    createdAt: issue.created_at,
    updatedAt: issue.updated_at,
    hasComments: issue.comments > 0,
  };
}

function toPerson(user: GitHubUser | null): TrackerPerson | null {
  return user && { username: user.login };
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: GitHubIssuesIntegration,
  };
};
