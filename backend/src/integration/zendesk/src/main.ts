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
 * Lists tickets with the incremental export, the only list that includes
 * archived tickets (closed for over 120 days). It needs an admin's token.
 * Syncing, comments and deletions are IssueTrackerIntegration's job.
 */
export class ZendeskIntegration extends IssueTrackerIntegration {
  private client: ApiClient;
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
    const email = (stringValue(credentials.email) ?? '').trim();
    const token = (stringValue(credentials.apiToken) ?? '').trim();
    const login = Buffer.from(`${email}/token:${token}`).toString('base64');
    this.client = new ApiClient('Zendesk', `${this.siteUrl}/api/v2`, {
      Authorization: `Basic ${login}`,
      Accept: 'application/json',
    });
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
