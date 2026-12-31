// Exact-match identity values (email addresses and display names today -
// a phone number, username, etc. would fit the same shape later).
// Deliberately NOT part of `metadata`: metadata is `{enabled: false}` in
// the Elasticsearch/OpenSearch mapping - stored but never indexed, by
// design (see feedback_no_metadata_in_ranking) - so an identity value
// living only in metadata is invisible to search entirely. `role` is a
// small, shared enum across integrations rather than per-integration
// (e.g. Gmail's `to`/`cc` both collapse to `recipient` - no current query
// need distinguishes them, and a bigger vocabulary just means more roles
// no one filters by yet). `value` must be lowercased by the integration
// before returning it - case-insensitive for the same reason regardless
// of whether it's an email or a name, and the mapping's `identities.value`
// keyword field applies no normalizer of its own; the write path is the
// single source of truth for casing. A single sender/recipient/organizer/
// participant can contribute MORE THAN ONE entry sharing the same role -
// one for their email, one for their display name when the source gives
// us one (see Gmail's/Google Calendar's toContent()) - rather than adding
// a separate `name` field, since the search-side `should` clause
// (search.service.ts) only ever term-matches the single `value` field.
import type { CustomLoggerService } from '../../common/logger/logger.service';
import type { IntegrationManifest } from '../../common/integration-loader/integration-loader.service';

export type IdentityRole = 'sender' | 'recipient' | 'organizer' | 'participant';

export interface Identity {
  value: string;
  role: IdentityRole;
}

/**
 * The consistent shape every integration must produce for its `content`, regardless
 * of source (email, crawled page, file, etc.). `title`/`body`/`source` are
 * all required - every integration must populate them (synthesizing a value where
 * there's no natural fit, e.g. a constructed deep link for `source`). Anything that
 * doesn't fit this shape - and isn't consistent across integrations - goes in
 * `metadata` instead. See plans/user-integration-content-polymorphic.md.
 */
export interface BaseContent {
  title: string; // the one field every render path can trust
  body: string; // main textual content, plain text where feasible
  source: string; // reference back to where this came from (URL, path, deep link, etc.)
  metadata: Record<string, unknown>; // everything integration-specific goes here instead
  identities: Identity[]; // exact-match sender/recipient/organizer/participant emails and display names - empty for integrations with no such concept (crawler, FTP)
}

/**
 * @param externalIds An array of unique identifiers from the external source (e.g., Gmail message IDs).
 * @returns A Promise that resolves to a Set containing the subset of IDs that already exist in our database.
 */
export type ContentExistenceChecker = (
  externalIds: string[],
) => Promise<Set<string>>;

export interface ContentState {
  externalId: string;
  externalTimestamp: Date | null;
  createdAt: Date | null;
  content?: Record<string, unknown>;
  searchableText?: string | null;
}

/**
 * A saved content's metadata, or {} when it has none. It's whatever this
 * integration stored earlier, so check each value before trusting it.
 */
export function contentStateMetadata(
  state: ContentState | undefined,
): Record<string, unknown> {
  const metadata = state?.content?.metadata;
  return metadata && typeof metadata === 'object'
    ? (metadata as Record<string, unknown>)
    : {};
}

export type ContentStateReader = (
  externalIds: string[],
) => Promise<Map<string, ContentState>>;

/**
 * @param prefix An externalId prefix (e.g. a normalized directory path with
 * a trailing slash) to match against.
 * @returns The set of all currently-known (non-deleted) externalIds for this
 * userIntegration that start with `prefix` - used by integrations that can
 * list a whole namespace (FTP directories, crawled URL trees) to detect
 * that a previously-seen id is now missing and should be emitted as deleted.
 */
export type KnownExternalIdsReader = (prefix: string) => Promise<Set<string>>;

// What a task carries depends on the integration and the task type (an
// FTP directory path, a Gmail page token). Each integration narrows it.
export type TaskPayload = object;

export abstract class BaseTask<TPayload extends TaskPayload = TaskPayload> {
  type: string;
  payload: TPayload;

  constructor(config: { type: string; payload: TPayload }) {
    const { type, payload } = config;
    this.type = type;
    this.payload = payload;
  }
}

// Base class for task output
// Each integration should extend this and define their own content structure
export class BaseTaskOutput {
  // Standard HTTP status code to indicate success or failure (200 = success, 500 = error)
  code: number;

  // External ID from the source system (for idempotency)
  id?: string;

  // The consistent content contract (REQUIRED) - see BaseContent above.
  // Ignored when `deleted` is true - a delete signal carries no content.
  content: BaseContent;

  // When the content was created in the external system
  timestamp?: Date | null;

  // Searchable text generated from content for full-text search (REQUIRED)
  // Integrations must generate this when creating outputs. Ignored when
  // `deleted` is true.
  searchableText: string;

  // Set true when the integration's source reports this id as removed
  // (a cancelled calendar event, a trashed/deleted email, etc.) rather than
  // created or changed. `id` must still be set - it's the only thing used
  // to find the row to remove. `content`/`timestamp`/`searchableText` are
  // ignored for a delete output; omit them.
  deleted?: boolean;

  constructor(config?: Partial<BaseTaskOutput>) {
    // Setting code to 0 by default to ensure explicit success/failure indication
    this.code = config?.code || 0;
    this.id = config?.id;
    this.content = config?.content || {
      title: '',
      body: '',
      source: '',
      metadata: {},
      identities: [],
    };
    this.timestamp = config?.timestamp;
    this.searchableText = config?.searchableText || '';
    this.deleted = config?.deleted;
  }
}

export abstract class BaseTaskResult {
  // processed documents, messages, etc.
  output: BaseTaskOutput[];

  // optional: follow-up tasks like subdirectories or files
  tasks?: BaseTask[];

  // optional: keys to merge into user_integration.sync_state (e.g. a sync
  // token for incremental sync), saved by PollingProcessor only after this
  // result's output has been saved. Set a key to null to clear it. The
  // current state reaches the integration as `credentials.__syncState`.
  syncState?: object;

  // TODO: possibly add other fields
  // like metadata, timing, file stats, etc.

  constructor() {
    this.output = [];
    this.tasks = [];
  }
}

export abstract class BaseAuthCredentials {
  [key: string]: string | number;
}

/**
 * Whether an integration can run on this install. Most integrations can
 * always run and don't implement anything. One that needs something outside
 * Canknowpy - its own container, like the crawler's headless browser - adds a
 * static `checkAvailability(): Promise<IntegrationAvailability>` to its
 * class. The backend reports the result with the integration (GET
 * /v1/integration), and the frontend warns with this text when `available`
 * is false. Keep the check cheap: it runs on every integration list
 * request (see common/service-status/service-probe.ts for a cached probe).
 */
export interface IntegrationAvailability {
  available: boolean;
  // Shown when unavailable, e.g. "The headless browser isn't installed".
  title?: string;
  message?: string;
  // Setup or troubleshooting guide for whatever is missing.
  docsUrl?: string;
}

/**
 * What an integration is constructed with: the user-integration's saved
 * credentials plus the reserved `__`-prefixed keys the poller adds
 * (`__config`, `__syncState`, `__integrationConfig`, `__forceRefetch`).
 * Values come from JSON, so each integration checks what it reads.
 */
export type IntegrationCredentials = Record<string, unknown>;

/**
 * Refreshes OAuth credentials under a lock shared by every worker, so two
 * tasks never refresh the same token at once. The backend's
 * CredentialService and the worker's BackendClient both provide it.
 */
export interface CredentialRefresher {
  getOAuthCredentials(
    userIntegrationId: string,
    refreshCallback: (
      currentCredentials: IntegrationCredentials,
    ) => Promise<IntegrationCredentials>,
  ): Promise<IntegrationCredentials>;
}

/**
 * One of the reserved `__` keys the poller adds to credentials, as an
 * object: {} when it's missing or not an object.
 */
export function reservedCredential(
  credentials: IntegrationCredentials | undefined,
  key: '__config' | '__syncState' | '__integrationConfig',
): Record<string, unknown> {
  const value = credentials?.[key];
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

/** A value from an untyped bag (credentials, config) if it's a string. */
export function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/**
 * The parts of a thrown error that integrations and the poller read.
 * Integrations throw plain Errors and HTTP-client errors (axios,
 * googleapis), which carry `code`, `status`, `response` and `config`; an
 * integration can also set `retryable`.
 */
export interface TaskError {
  message?: string;
  stack?: string;
  code?: string | number;
  status?: number;
  retryable?: boolean;
  response?: {
    status?: number;
    statusText?: string;
    data?: { error?: unknown; [key: string]: unknown };
    headers?: Record<string, unknown>;
  };
  config?: { url?: string; method?: string; data?: unknown };
}

export function asTaskError(error: unknown): TaskError {
  if (error && typeof error === 'object') {
    return error as TaskError;
  }
  return { message: String(error) };
}

export type IntegrationLogger = Pick<
  CustomLoggerService,
  'logWithContext' | 'warnWithContext' | 'errorWithContext' | 'debugWithContext'
>;

export abstract class BaseIntegration<
  TCredentials extends IntegrationCredentials = IntegrationCredentials,
> {
  protected credentials: TCredentials;
  protected manifest: Partial<IntegrationManifest>;
  protected contentExists: ContentExistenceChecker;
  protected contentStateReader: ContentStateReader;
  protected knownExternalIdsReader: KnownExternalIdsReader;
  protected credentialService?: CredentialRefresher;
  protected userIntegrationId?: string;
  protected logger?: IntegrationLogger;
  // Run-scoped "re-pull everything, ignore what I already have" flag. Set
  // only for a user-triggered force re-sync (see PollingProducer
  // .createForcedPollTask); reaches every plugin via the reserved
  // `credentials.__forceRefetch` bag key, exactly like `__syncState`/
  // `__config`. Deliberately NEVER persisted to user_integration.sync_state -
  // it lives only on the in-flight job, so a normal poll the next minute goes
  // back to its usual skip logic instead of re-pulling forever. Each
  // integration decides what "ignore what I already have" means for its own
  // skip predicate (Jellyfin Etag, crawler refreshMode, Gmail historyId +
  // existence filter, Calendar sync token).
  protected forceRefetch: boolean = false;

  constructor(
    credentials: TCredentials,
    contentExists?: ContentExistenceChecker,
    credentialService?: CredentialRefresher,
    userIntegrationId?: string,
    logger?: IntegrationLogger,
    contentStateReader?: ContentStateReader,
    manifest?: Partial<IntegrationManifest>,
    // Appended after manifest (rather than inserted earlier) so every
    // existing integration's positional super(...) call - which stops at
    // manifest - keeps working unchanged; only integrations that actually
    // want delete-by-prefix detection need to pass this.
    knownExternalIdsReader?: KnownExternalIdsReader,
  ) {
    this.credentials = credentials;
    this.manifest = manifest || {};
    this.contentExists = contentExists || (async () => new Set());
    this.contentStateReader =
      contentStateReader ||
      (async (externalIds: string[]) => {
        const existing = await this.contentExists(externalIds);
        const map = new Map<string, ContentState>();
        for (const externalId of existing) {
          map.set(externalId, {
            externalId,
            externalTimestamp: null,
            createdAt: null,
          });
        }
        return map;
      });
    this.knownExternalIdsReader =
      knownExternalIdsReader || (async () => new Set<string>());
    this.credentialService = credentialService;
    this.userIntegrationId = userIntegrationId;
    this.logger = logger;
    this.forceRefetch = Boolean(credentials?.__forceRefetch);
  }

  /** Validate the provided credentials */
  abstract validateAuthentication(): Promise<boolean>;

  /** Called once when integration is first configured */
  async initialize(): Promise<void> {
    // Optional: override if your integration needs setup (e.g., establish connections)
  }

  /**
   * Run a task against the integration.
   * This can return raw payloads, pages, or queued items.
   */
  abstract runTask(task: BaseTask): Promise<BaseTaskResult>;

  /**
   * Transform whatever raw data the integration fetched (a parsed email, a crawled
   * page, a file listing entry, etc.) into the consistent BaseContent shape.
   * This is the one place per integration where domain-specific fields get mapped
   * into title/body/source, with everything else going into metadata.
   * @param raw - Integration-specific raw input (shape varies per integration)
   */
  abstract toContent(raw: unknown): BaseContent;

  /**
   * Derive searchable text from a BaseContent object for full-text search.
   * Default implementation concatenates title/body - integrations only need
   * to override this if they want additional searchable terms not present in body
   * (e.g. a sender's email address that lives in `metadata`, not `body`).
   * @param content - The consistent content structure
   * @returns Searchable text string (trimmed)
   */
  toSearchableText(content: BaseContent): string {
    return [content.title, content.body].filter(Boolean).join(' ').trim();
  }

  /** Optional: clean-up logic or disconnect */
  async shutdown(): Promise<void> {
    // Override for things like closing FTP connections, etc.
  }

  /** Utility to get auth key */
  getCredential(key: string): unknown {
    return this.credentials[key];
  }

  protected getManifestCredentialDefault(key: string): unknown {
    return this.manifest?.credentials?.[key]?.default;
  }

  protected getCredentialWithManifestDefault(key: string): unknown {
    const value = this.getCredential(key);
    const isEmptyString = typeof value === 'string' && value.trim() === '';
    if (value === undefined || value === null || isEmptyString) {
      return this.getManifestCredentialDefault(key);
    }
    return value;
  }

  async getContentState(
    externalIds: string[],
  ): Promise<Map<string, ContentState>> {
    if (!externalIds || externalIds.length === 0) {
      return new Map<string, ContentState>();
    }
    return this.contentStateReader(externalIds);
  }

  /** All currently-known (non-deleted) externalIds starting with `prefix`. */
  async getKnownExternalIds(prefix: string): Promise<Set<string>> {
    if (!prefix) {
      return new Set<string>();
    }
    return this.knownExternalIdsReader(prefix);
  }
}
