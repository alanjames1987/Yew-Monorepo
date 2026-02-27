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
  content?: Record<string, any>;
  searchableText?: string | null;
}

export type ContentStateReader = (
  externalIds: string[],
) => Promise<Map<string, ContentState>>;

export abstract class BaseTask {
  type: string;
  payload: any;

  constructor(config: { type: string; payload: any }) {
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

  // Integration-specific content structure (each integration defines its own)
  content?: any;

  // When the content was created in the external system
  timestamp?: Date | null;

  // Searchable text generated from content for full-text search (REQUIRED)
  // Integrations must generate this when creating outputs
  searchableText: string;

  constructor(config?: Partial<BaseTaskOutput>) {
    // Setting code to 0 by default to ensure explicit success/failure indication
    this.code = config?.code || 0;
    this.id = config?.id;
    this.content = config?.content;
    this.timestamp = config?.timestamp;
    this.searchableText = config?.searchableText || '';
  }
}

export abstract class BaseTaskResult {
  // processed documents, messages, etc.
  output: any[];

  // optional: follow-up tasks like subdirectories or files
  tasks?: BaseTask[];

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

export abstract class BaseIntegration {
  protected credentials: any;
  protected manifest: Record<string, any>;
  protected contentExists: ContentExistenceChecker;
  protected contentStateReader: ContentStateReader;
  protected credentialService?: any; // CredentialService from common/credential
  protected userIntegrationId?: string;
  protected logger?: any; // CustomLoggerService from common/logger

  constructor(
    credentials: any,
    contentExists?: ContentExistenceChecker,
    credentialService?: any,
    userIntegrationId?: string,
    logger?: any,
    contentStateReader?: ContentStateReader,
    manifest?: Record<string, any>,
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
    this.credentialService = credentialService;
    this.userIntegrationId = userIntegrationId;
    this.logger = logger;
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
   * Transform integration-specific content into searchable text for full-text search.
   * This method should concatenate relevant fields from the content into a single string.
   * @param content - The integration-specific content structure
   * @returns Searchable text string (should be trimmed and limited to reasonable size)
   */
  abstract toSearchableText(content: any): string;

  /** Optional: clean-up logic or disconnect */
  async shutdown(): Promise<void> {
    // Override for things like closing FTP connections, etc.
  }

  /** Utility to get auth key */
  getCredential(key: string): string | number | undefined {
    return this.credentials[key];
  }

  protected getManifestCredentialDefault(key: string): any {
    return this.manifest?.credentials?.[key]?.default;
  }

  protected getCredentialWithManifestDefault(key: string): any {
    const value = this.getCredential(key);
    const isEmptyString = typeof value === 'string' && value.trim() === '';
    if (value === undefined || value === null || isEmptyString) {
      return this.getManifestCredentialDefault(key);
    }
    return value;
  }

  async getContentState(externalIds: string[]): Promise<Map<string, ContentState>> {
    if (!externalIds || externalIds.length === 0) {
      return new Map<string, ContentState>();
    }
    return this.contentStateReader(externalIds);
  }
}
