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
import {
  ApiRequester,
  getJson,
  normalizeBaseUrl,
  QueryParameters,
  sendRequest,
  toApiError,
} from '../../_base/http';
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

// Zendesk has no projects, so every ticket is in this one
const TICKETS = 'tickets';
// Each changed ticket's comments are read in the same task as its page
// The most the export allows. It allows only 10 requests a minute.
const TICKETS_PAGE_SIZE = 1000;
const COMMENTS_PAGE_SIZE = 100;

interface ZendeskUser {
  id: number;
  name?: string;
  email?: string | null;
}

interface ZendeskTicket {
  id: number;
  subject: string | null;
  description: string | null;
  status: string;
  tags?: string[];
  requester_id?: number | null;
  assignee_id?: number | null;
  created_at: string;
  updated_at: string;
}

interface ExportPage {
  tickets: ZendeskTicket[];
  users?: ZendeskUser[];
  after_cursor: string | null;
  end_of_stream: boolean;
}

interface CommentPage {
  comments: { author_id: number; plain_body?: string; body: string }[];
  users?: ZendeskUser[];
  meta?: { has_more: boolean; after_cursor: string | null };
}

/**
 * Calls Zendesk's API with a token from the account's OAuth client, by the
 * client credentials grant: Zendesk is ending API tokens on April 30, 2027.
 * Zendesk gives no refresh token for it, so a token is asked for when the
 * last one runs out. A wrong ID or secret answers 401, which asks the user to
 * update the settings.
 */
class ZendeskClient implements ApiRequester {
  private readonly siteUrl: string;
  private readonly clientId: string;
  private readonly clientSecret: string;
  private token: { value: string; expiresAt: number } | null = null;

  constructor(siteUrl: string, clientId: string, clientSecret: string) {
    this.siteUrl = siteUrl;
    this.clientId = clientId;
    this.clientSecret = clientSecret;
  }

  async request(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${await this.accessToken()}`);
    headers.set('Accept', 'application/json');
    const response = await sendRequest(
      'Zendesk',
      `${this.siteUrl}/api/v2${path}`,
      { ...init, headers },
    );
    if (!response.ok) {
      throw await toApiError('Zendesk', response);
    }
    return response;
  }

  getJson<T>(path: string, query?: QueryParameters): Promise<T> {
    return getJson(this, path, query);
  }

  private async accessToken(): Promise<string> {
    if (this.token && Date.now() < this.token.expiresAt) {
      return this.token.value;
    }
    const response = await sendRequest(
      'Zendesk',
      `${this.siteUrl}/oauth/tokens`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'client_credentials',
          client_id: this.clientId,
          client_secret: this.clientSecret,
          // Reading only. Covers tickets, archived ones too, and their users
          scope: 'read',
        }),
      },
    );
    if (!response.ok) {
      throw await toApiError('Zendesk', response);
    }
    const { access_token, expires_in } = (await response.json()) as {
      access_token: string;
      expires_in?: number | null;
    };
    this.token = {
      value: access_token,
      // A minute early, so a token doesn't run out mid-request. Clients made
      // before April 2026 give tokens that don't run out
      expiresAt: expires_in
        ? Date.now() + (expires_in - 60) * 1000
        : Number.POSITIVE_INFINITY,
    };
    return access_token;
  }
}

/**
 * Lists tickets with the incremental export, the only list that includes
 * archived tickets (closed for over 120 days). Its OAuth client must be an
 * admin's.
 * Syncing, comments and deletions are IssueTrackerIntegration's job.
 */
export class ZendeskIntegration extends IssueTrackerIntegration {
  private client: ZendeskClient;
  private siteUrl: string;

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
    this.siteUrl = normalizeBaseUrl(
      (stringValue(credentials.siteUrl) ?? '').replace(
        /\/(agent|hc)\/?.*$/,
        '',
      ),
    ).replace(/^http:/, 'https:');
    this.client = new ZendeskClient(
      this.siteUrl,
      (stringValue(credentials.clientId) ?? '').trim(),
      (stringValue(credentials.clientSecret) ?? '').trim(),
    );
  }

  protected listProjects(): Promise<string[]> {
    // Checks the login, as the base expects of this
    return this.client.getJson('/users/me.json').then(() => {
      return [TICKETS];
    });
  }

  protected async listIssues(
    _project: string,
    _page: number,
    since?: string,
    pageToken?: string,
  ): Promise<IssuePage> {
    const page = await this.client.getJson<ExportPage>(
      '/incremental/tickets/cursor.json',
      pageToken
        ? { cursor: pageToken, include: 'users', per_page: TICKETS_PAGE_SIZE }
        : {
            start_time: since
              ? Math.floor(new Date(since).getTime() / 1000)
              : 0,
            include: 'users',
            per_page: TICKETS_PAGE_SIZE,
          },
    );
    const people = peopleById(page.users);
    return {
      issues: page.tickets
        .filter((ticket) => {
          return ticket.status !== 'deleted';
        })
        .map((ticket) => {
          return this.toTrackerIssue(ticket, people);
        }),
      // The export lists deleted tickets too
      deleted: page.tickets
        .filter((ticket) => {
          return ticket.status === 'deleted';
        })
        .map((ticket) => {
          return ticket.id;
        }),
      hasMore: !page.end_of_stream && Boolean(page.after_cursor),
      nextPageToken: page.after_cursor ?? undefined,
    };
  }

  protected async listComments(
    _project: string,
    issue: TrackerIssue,
  ): Promise<TrackerComment[]> {
    const comments: TrackerComment[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.client.getJson<CommentPage>(
        `/tickets/${issue.number}/comments.json`,
        {
          include: 'users',
          'page[size]': COMMENTS_PAGE_SIZE,
          'page[after]': cursor,
        },
      );
      const people = peopleById(page.users);
      comments.push(
        ...page.comments.map((comment) => {
          return {
            author: people.get(comment.author_id) ?? null,
            body: comment.plain_body ?? comment.body,
          };
        }),
      );
      cursor = page.meta?.has_more
        ? (page.meta.after_cursor ?? undefined)
        : undefined;
    } while (cursor);
    // The first comment is the ticket's description
    return comments.slice(1);
  }

  private toTrackerIssue(
    ticket: ZendeskTicket,
    people: Map<number, TrackerPerson>,
  ): TrackerIssue {
    const assignee = people.get(ticket.assignee_id ?? -1);
    return {
      number: ticket.id,
      reference: `#${ticket.id}`,
      title: ticket.subject || `Ticket #${ticket.id}`,
      body: ticket.description ?? '',
      url: `${this.siteUrl}/agent/tickets/${ticket.id}`,
      state: ticket.status,
      labels: ticket.tags ?? [],
      author: people.get(ticket.requester_id ?? -1) ?? null,
      assignees: assignee ? [assignee] : [],
      createdAt: ticket.created_at,
      updatedAt: ticket.updated_at,
      hasComments: true,
    };
  }
}

function peopleById(users: ZendeskUser[] = []): Map<number, TrackerPerson> {
  return new Map(
    users.map((user) => {
      return [user.id, { name: user.name, email: user.email }];
    }),
  );
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: ZendeskIntegration,
  };
};
