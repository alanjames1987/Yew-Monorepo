export abstract class BaseTask {
  type: string;
  payload: any;

  constructor(config: { type: string; payload: any }) {
    const { type, payload } = config;
    this.type = type;
    this.payload = payload;
  }
}

export abstract class BaseAuthCredentials {
  [key: string]: string | number;
}

export abstract class BaseSource {
  protected credentials: BaseAuthCredentials;

  constructor(credentials: BaseAuthCredentials) {
    this.credentials = credentials;
  }

  /** Validate the provided credentials */
  abstract validateAuthentication(): Promise<boolean>;

  /** Called once when source is first configured */
  async initialize(): Promise<void> {
    // Optional: override if your source needs setup (e.g., establish connections)
  }

  /**
   * Fetch raw data from the source.
   * This can return raw payloads, pages, or queued items.
   */
  abstract fetchData(task: BaseTask): Promise<any>;

  /**
   * Process raw data into a common schema for indexing (e.g. for Elasticsearch).
   * Could return documents, messages, files, etc.
   */
  abstract processData(data: any): Promise<any[]>;

  /**
   * Determine the next task, if the source is paginated or incremental.
   */
  abstract getNextTask(currentTask: BaseTask | null): Promise<BaseTask | null>;

  /** Optional: clean-up logic or disconnect */
  async shutdown(): Promise<void> {
    // Override for things like closing FTP connections, etc.
  }

  /** Utility to get auth key */
  getCredential(key: string): string | number | undefined {
    return this.credentials[key];
  }
}
