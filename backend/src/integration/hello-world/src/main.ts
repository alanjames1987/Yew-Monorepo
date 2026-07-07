import { helloWorld } from 'hello-world-npm';

import {
  BaseIntegration,
  BaseAuthCredentials,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
  BaseContent,
} from '../../_base/main';

export type HelloWorldTaskType = 'start' | 'helloworld' | 'goodbye';

export class HelloWorldTaskPayload {
  sentence: string;

  constructor(config: HelloWorldTaskPayload) {
    this.sentence = '';

    const { sentence } = config || {};

    if (sentence) {
      this.sentence = sentence;
    }
  }
}

export class HelloWorldTask extends BaseTask {
  type: HelloWorldTaskType;
  payload: HelloWorldTaskPayload;

  constructor(type: HelloWorldTaskType, payload: HelloWorldTaskPayload) {
    super({ type, payload });
    this.type = type;
    this.payload = payload;
  }
}

// Raw fields before mapping into the consistent BaseContent shape via toContent().
export interface HelloWorldRawGreeting {
  message: string;
  type: string;
}

export class HelloWorldTaskOutput extends BaseTaskOutput {
  id: string;
  content: BaseContent;
  timestamp: Date | null;
  searchableText: string;

  constructor(config: {
    code: number;
    id: string;
    content: BaseContent;
    timestamp: Date | null;
    searchableText: string;
  }) {
    super(config);
    this.id = config.id;
    this.content = config.content;
    this.timestamp = config.timestamp;
    this.searchableText = config.searchableText;
  }
}

export class HelloWorldTaskResult extends BaseTaskResult {
  output: HelloWorldTaskOutput[];
  tasks?: HelloWorldTask[];

  constructor(config?: HelloWorldTaskResult) {
    super();
    this.output = config?.output || [];
    this.tasks = config?.tasks || [];
  }
}

export class HelloWorldAuthCredentials extends BaseAuthCredentials {
  constructor() {
    super();
  }
}

export class HelloWorldIntegration extends BaseIntegration {
  constructor(
    credentials: HelloWorldAuthCredentials,
    contentExists?: any,
    credentialService?: any,
    userIntegrationId?: string,
    logger?: any,
    contentStateReader?: any,
    manifest?: any,
  ) {
    super(
      credentials,
      contentExists,
      credentialService,
      userIntegrationId,
      logger,
      contentStateReader,
      manifest,
    );
  }

  // TODO: should this try catch?
  public async initialize(): Promise<void> {}

  public async validateAuthentication(): Promise<boolean> {
    return true;
  }

  public async runTask(task: HelloWorldTask): Promise<HelloWorldTaskResult> {
    const output: HelloWorldTaskOutput[] = [];
    const tasks: HelloWorldTask[] = [];

    // Determine what type of task to run
    if (task.type === 'start') {
      // "start" task initiates the hello world flow
      // Delegate to helloworld task
      const message = helloWorld();
      const content = this.toContent({ message, type: 'greeting' });

      output.push(
        new HelloWorldTaskOutput({
          code: 200,
          id: `hello-${Date.now()}`,
          timestamp: new Date(),
          content,
          searchableText: this.toSearchableText(content),
        }),
      );

      tasks.push(
        new HelloWorldTask('goodbye', {
          sentence: message,
        }),
      );
    } else if (task.type === 'helloworld') {
      const message = helloWorld();
      const content = this.toContent({ message, type: 'greeting' });

      output.push(
        new HelloWorldTaskOutput({
          code: 200,
          id: `hello-${Date.now()}`,
          timestamp: new Date(),
          content,
          searchableText: this.toSearchableText(content),
        }),
      );

      tasks.push(
        new HelloWorldTask('goodbye', {
          sentence: message,
        }),
      );
    } else if (task.type === 'goodbye') {
      const content = this.toContent({
        message: task.payload.sentence,
        type: 'farewell',
      });

      output.push(
        new HelloWorldTaskOutput({
          code: 200,
          id: `goodbye-${Date.now()}`,
          timestamp: new Date(),
          content,
          searchableText: this.toSearchableText(content),
        }),
      );
    }

    return new HelloWorldTaskResult({
      output,
      tasks,
    });
  }

  /**
   * Map a raw greeting/farewell into the consistent BaseContent shape.
   * No natural `source` for a toy/test-only integration with nothing to
   * reference back to - left as an empty string.
   */
  public toContent(raw: HelloWorldRawGreeting): BaseContent {
    const title =
      raw.type === 'farewell' ? 'Goodbye message' : 'Hello World greeting';

    return {
      title,
      summary: raw.message || '',
      body: raw.message || '',
      source: '',
      metadata: { type: raw.type },
    };
  }
}

// register
export const integration = () => {
  return {
    manifest: require('../manifest.json'),
    Integration: HelloWorldIntegration,
  };
};
