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

export abstract class BaseTaskOutput {
  output: any[];         // processed documents, messages, etc.
  nextTasks?: BaseTask[]; // optional: follow-up tasks like subdirectories or files
  metadata?: object;      // optional: diagnostics, timing, file stats, etc.

  constructor() {
    this.output = [];
    this.nextTasks = [];
    this.metadata = {};
  }
}

export abstract class BaseSource {
  private credentials: any;

  constructor(credentials: any) {
    this.credentials = credentials;
  }

  /** Validate the provided credentials */
  abstract validateAuthentication(): Promise<boolean>;

  /** Called once when source is first configured */
  async initialize(): Promise<void> {
    // Optional: override if your source needs setup (e.g., establish connections)
  }

  /**
   * Run a task against the source.
   * This can return raw payloads, pages, or queued items.
   */
  abstract runTask(task: BaseTask): Promise<any>;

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
