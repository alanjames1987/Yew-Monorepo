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

interface GiteaRepository {
  full_name: string;
  has_issues: boolean;
}

interface GiteaUser {
  login: string;
  full_name?: string;
  email?: string;
}

interface GiteaIssue {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  state: string;
  labels: { name: string }[] | null;
  user: GiteaUser | null;
  assignees?: GiteaUser[] | null;
  created_at: string;
  updated_at: string;
  comments: number;
}

/** Syncing, comments and deletions are IssueTrackerIntegration's job. */
export class GiteaIssuesIntegration extends IssueTrackerIntegration {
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
    const serverUrl = stringValue(credentials.serverUrl) ?? '';
    this.client = new ApiClient(
      'Gitea',
      `${normalizeBaseUrl(serverUrl)}/api/v1`,
      { Authorization: `token ${token}` },
    );
    this.projects = parseProjectList(credentials.projects);
  }

  protected async listProjects(): Promise<string[]> {
    const names: string[] = [];
    // Also corrects upper and lower case, and fails for a wrong name
    for (const project of this.projects) {
      const repository = await this.client.getJson<GiteaRepository>(
        `/repos/${project}`,
      );
      names.push(repository.full_name);
    }
    if (this.projects.length > 0) {
      return names;
    }

    let hasMore = true;
    for (let page = 1; hasMore; page++) {
      const repositories = await this.client.getJson<GiteaRepository[]>(
        '/user/repos',
        { limit: PAGE_SIZE, page },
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
    const issues = await this.client.getJson<GiteaIssue[]>(
      `/repos/${project}/issues`,
      // Newest first by creation: Gitea has no other order (checked on 28.5)
      {
        state: 'all',
        type: 'issues',
        limit: PAGE_SIZE,
        page,
        since,
      },
    );
    return {
      issues: issues.map(toTrackerIssue),
      // The server can use a smaller page size than we ask for
      hasMore: issues.length > 0,
    };
  }

  protected async listComments(
    project: string,
    issue: TrackerIssue,
  ): Promise<TrackerComment[]> {
    // Gitea returns every comment at once
    const comments = await this.client.getJson<
      { user: GiteaUser | null; body: string }[]
    >(`/repos/${project}/issues/${issue.number}/comments`);
    return comments.map(({ user, body }) => {
      return { author: toPerson(user), body };
    });
  }
}

function toTrackerIssue(issue: GiteaIssue): TrackerIssue {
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

function toPerson(user: GiteaUser | null): TrackerPerson | null {
  return (
    user && { username: user.login, name: user.full_name, email: user.email }
  );
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: GiteaIssuesIntegration,
  };
};
