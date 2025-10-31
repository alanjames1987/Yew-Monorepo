export abstract class BaseTask {
  type: string;
  payload: any;

  constructor(config: { type: string; payload: any }) {
    const { type, payload } = config;
    this.type = type;
    this.payload = payload;
  }
}

// the contents of this class should be directly usable by the task runner
// to insert the data into the search index
export class BaseTaskOutput {
  // standard HTTP status code to indicate success or failure
  code: number;

  name: string;
  content: string;
  // TODO: add more fields
  // like the date the record / file was created

  constructor(config?: BaseTaskOutput) {
    // setting code to 0 by default
    // this makes sure that we don't get a 200 by default
    this.code = config?.code || 0;
    this.name = config?.name || '';
    this.content = config?.content || '';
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
  private credentials: any;

  constructor(credentials: any) {
    this.credentials = credentials;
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

  /** Optional: clean-up logic or disconnect */
  async shutdown(): Promise<void> {
    // Override for things like closing FTP connections, etc.
  }

  /** Utility to get auth key */
  getCredential(key: string): string | number | undefined {
    return this.credentials[key];
  }
}
