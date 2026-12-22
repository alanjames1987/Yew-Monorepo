import manifest from '../manifest.json';

import {
  ContentExistenceChecker,
  ContentStateReader,
  CredentialRefresher,
  IntegrationCredentials,
  IntegrationLogger,
  KnownExternalIdsReader,
  reservedCredential,
} from '../../_base/main';
import {
  authorizationUrl,
  exchangeCode,
  OAuthClient,
  OAuthProvider,
  siteUrl,
  tokenCredentials,
} from '../../_base/oauth';
import {
  IssuePage,
  IssueTrackerIntegration,
  TrackerComment,
  TrackerIssue,
} from '../../_base/issue-tracker';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';

const SALESFORCE: OAuthProvider = {
  name: 'Salesforce',
  authorizeUrl: '{site}/services/oauth2/authorize',
  tokenUrl: '{site}/services/oauth2/token',
  scopes: ['api', 'refresh_token'],
};
const API_VERSION = 'v62.0';

/** The kinds of records indexed, and what each one calls its parts. */
const OBJECTS: Record<
  string,
  { title: string; reference?: string; state?: string }
> = {
  Account: { title: 'Name' },
  Contact: { title: 'Name' },
  Opportunity: { title: 'Name', state: 'StageName' },
  Case: { title: 'Subject', reference: 'CaseNumber', state: 'Status' },
  Lead: { title: 'Name', state: 'Status' },
};
// Fields whose values read as text
const TEXT_TYPES = new Set([
  'string',
  'textarea',
  'picklist',
  'multipicklist',
  'email',
  'phone',
  'url',
  'currency',
  'double',
  'int',
  'percent',
  'date',
]);
// Shown elsewhere, or not worth finding
const SKIPPED_FIELDS = new Set([
  'Name',
  'Subject',
  'Description',
  'CaseNumber',
  'Status',
  'StageName',
  'FirstName',
  'LastName',
  'Salutation',
  'MiddleName',
  'Suffix',
  'PhotoUrl',
  'Jigsaw',
  'JigsawContactId',
  'CleanStatus',
]);

interface Describe {
  fields: { name: string; label: string; type: string }[];
}

interface SalesforceRecord {
  Id: string;
  CreatedDate: string;
  SystemModstamp: string;
  Description?: string | null;
  Owner?: { Name?: string } | null;
  CreatedBy?: { Name?: string; Email?: string } | null;
  [field: string]: unknown;
}

interface QueryResult<T> {
  records: T[];
  done: boolean;
  nextRecordsUrl?: string;
}

/**
 * Each kind of record is a "project", and each record an issue, so syncing
 * and deletions are IssueTrackerIntegration's job. A case's comments are its
 * comments.
 */
export class SalesforceIntegration extends IssueTrackerIntegration {
  private client: OAuthClient;
  private integrationConfig: Record<string, unknown>;
  // Field labels by name, for each kind of record
  private labels = new Map<string, Map<string, string>>();
  // The fields shown apart from the others, such as the name
  private ownFields = new Map<string, string[]>();

  static generateAuthorizationUrl(
    redirectUri: string,
    state: string,
    integrationConfig?: Record<string, unknown>,
  ): string {
    return authorizationUrl(SALESFORCE, redirectUri, state, integrationConfig);
  }

  static exchangeCodeForTokens(
    code: string,
    redirectUri: string,
    integrationConfig?: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    return exchangeCode(SALESFORCE, code, redirectUri, integrationConfig);
  }

  static validateTokens(
    tokens: Record<string, unknown>,
  ): IntegrationCredentials {
    return tokenCredentials(tokens);
  }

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
    this.client = new OAuthClient(
      SALESFORCE,
      credentials,
      credentialService,
      userIntegrationId,
    );
    this.integrationConfig = reservedCredential(
      credentials,
      '__integrationConfig',
    );
  }

  // Read when needed, since registration builds every integration without
  // credentials, and a missing site URL throws
  private get site(): string {
    return siteUrl(this.integrationConfig);
  }

  /** Every kind the user can read. Checks the login too. */
  protected async listProjects(): Promise<string[]> {
    const { sobjects } = await this.client.getJson<{
      sobjects: { name: string; queryable: boolean }[];
    }>(`${this.site}/services/data/${API_VERSION}/sobjects`);
    return Object.keys(OBJECTS).filter((name) => {
      return sobjects.some((object) => {
        return object.name === name && object.queryable;
      });
    });
  }

  protected async listIssues(
    object: string,
    _page: number,
    since?: string,
    pageToken?: string,
  ): Promise<IssuePage> {
    const fields = await this.fieldsOf(object);
    const result = await this.client.getJson<QueryResult<SalesforceRecord>>(
      pageToken
        ? `${this.site}${pageToken}`
        : `${this.site}/services/data/${API_VERSION}/query`,
      pageToken
        ? {}
        : {
            q: [
              `SELECT ${['Id', 'CreatedDate', 'SystemModstamp', ...fields].join(', ')}`,
              `FROM ${object}`,
              // SOQL takes date-times without quotes or milliseconds
              since
                ? `WHERE SystemModstamp > ${since.replace(/\.\d+Z$/, 'Z')}`
                : '',
              'ORDER BY SystemModstamp ASC',
            ]
              .filter(Boolean)
              .join(' '),
          },
    );
    return {
      issues: result.records.map((record) => {
        return this.toTrackerIssue(object, record);
      }),
      hasMore: !result.done && Boolean(result.nextRecordsUrl),
      nextPageToken: result.nextRecordsUrl,
    };
  }

  protected async listComments(
    object: string,
    issue: TrackerIssue,
  ): Promise<TrackerComment[]> {
    if (object !== 'Case') {
      return [];
    }
    type Comment = {
      CommentBody: string | null;
      CreatedBy?: { Name?: string; Email?: string } | null;
    };
    const records: Comment[] = [];
    // A long case's comments come in more than one batch
    let next: string | undefined = undefined;
    do {
      const result: QueryResult<Comment> = await this.client.getJson<
        QueryResult<Comment>
      >(
        next
          ? `${this.site}${next}`
          : `${this.site}/services/data/${API_VERSION}/query`,
        next
          ? {}
          : {
              q: `SELECT CommentBody, CreatedBy.Name, CreatedBy.Email FROM CaseComment WHERE ParentId = '${String(issue.number).replace(/[^A-Za-z0-9]/g, '')}' ORDER BY CreatedDate ASC`,
            },
      );
      records.push(...result.records);
      next = result.done ? undefined : result.nextRecordsUrl;
    } while (next);
    return records
      .filter((comment) => {
        return comment.CommentBody;
      })
      .map((comment) => {
        return {
          author: comment.CreatedBy?.Name
            ? { name: comment.CreatedBy.Name, email: comment.CreatedBy.Email }
            : null,
          body: comment.CommentBody,
        };
      });
  }

  /** The text fields of a kind of record, custom ones included. */
  private async fieldsOf(object: string): Promise<string[]> {
    if (!this.labels.has(object)) {
      const describe = await this.client.getJson<Describe>(
        `${this.site}/services/data/${API_VERSION}/sobjects/${object}/describe`,
      );
      const names = new Set(
        describe.fields.map(({ name }) => {
          return name;
        }),
      );
      const kind = OBJECTS[object];
      this.labels.set(
        object,
        new Map(
          describe.fields
            .filter((field) => {
              return (
                TEXT_TYPES.has(field.type) &&
                !SKIPPED_FIELDS.has(field.name) &&
                ![kind.title, kind.reference, kind.state].includes(field.name)
              );
            })
            .map((field) => {
              return [field.name, field.label];
            }),
        ),
      );
      // Read with the record, and shown apart from its fields
      this.ownFields.set(
        object,
        [kind.title, kind.reference, kind.state, 'Description'].filter(
          (name): name is string => {
            return Boolean(name) && names.has(name);
          },
        ),
      );
    }
    return [
      ...this.ownFields.get(object),
      ...this.labels.get(object).keys(),
      // A case's or lead's owner can be a queue, which has no email address
      'Owner.Name',
      'CreatedBy.Name',
      'CreatedBy.Email',
    ];
  }

  private toTrackerIssue(
    object: string,
    record: SalesforceRecord,
  ): TrackerIssue {
    const kind = OBJECTS[object];
    const lines = [...(this.labels.get(object) ?? new Map())]
      .map(([name, label]) => {
        const value = record[name];
        return value === null || value === undefined || value === ''
          ? ''
          : `${label}: ${String(value)}`;
      })
      .filter(Boolean);
    const title = String(record[kind.title] ?? '') || `${object} ${record.Id}`;
    return {
      number: record.Id,
      reference: [
        object,
        kind.reference ? String(record[kind.reference] ?? '') : '',
      ]
        .filter(Boolean)
        .join(' '),
      title,
      body: [record.Description ?? '', ...lines].filter(Boolean).join('\n'),
      url: `${this.site}/lightning/r/${object}/${record.Id}/view`,
      state: kind.state ? String(record[kind.state] ?? '') : '',
      labels: [],
      author: record.CreatedBy?.Name
        ? { name: record.CreatedBy.Name, email: record.CreatedBy.Email }
        : null,
      assignees: record.Owner?.Name ? [{ name: record.Owner.Name }] : [],
      createdAt: record.CreatedDate,
      updatedAt: record.SystemModstamp,
      hasComments: object === 'Case',
    };
  }
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: SalesforceIntegration,
  };
};
