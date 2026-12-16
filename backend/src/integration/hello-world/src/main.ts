import manifest from '../manifest.json';
import { helloWorld } from 'hello-world-npm';

import {
  BaseIntegration,
  BaseAuthCredentials,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
  BaseContent,
  ContentExistenceChecker,
  CredentialRefresher,
  IntegrationLogger,
  ContentStateReader,
  IntegrationCredentials,
} from '../../_base/main';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import { helloWorldLogs } from './hello-world.log';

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
    credentials: IntegrationCredentials,
    contentExists?: ContentExistenceChecker,
    credentialService?: CredentialRefresher,
    userIntegrationId?: string,
    logger?: IntegrationLogger,
    contentStateReader?: ContentStateReader,
    manifest?: Partial<IntegrationManifest>,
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

    if (this.logger) {
      this.logger.logWithContext(helloWorldLogs.constructorCalled, {
        module: 'HelloWorldIntegration',
        method: 'constructor',
        userIntegrationId,
        hasLogger: !!logger,
      });
    }
  }

  // TODO: should this try catch?
  public async initialize(): Promise<void> {
    if (this.logger) {
      this.logger.logWithContext(helloWorldLogs.initializeCalled, {
        module: 'HelloWorldIntegration',
        method: 'initialize',
        userIntegrationId: this.userIntegrationId,
      });
    }
  }

  public async validateAuthentication(): Promise<boolean> {
    if (this.logger) {
      this.logger.logWithContext(helloWorldLogs.validateAuthenticationCalled, {
        module: 'HelloWorldIntegration',
        method: 'validateAuthentication',
        userIntegrationId: this.userIntegrationId,
      });
      this.logger.logWithContext(
        helloWorldLogs.validateAuthenticationSucceeded,
        {
          module: 'HelloWorldIntegration',
          method: 'validateAuthentication',
          userIntegrationId: this.userIntegrationId,
        },
      );
    }
    return true;
  }

  public async runTask(task: HelloWorldTask): Promise<HelloWorldTaskResult> {
    const output: HelloWorldTaskOutput[] = [];
    const tasks: HelloWorldTask[] = [];

    if (this.logger) {
      this.logger.logWithContext(
        helloWorldLogs.runTaskReceived.replace({ taskType: task.type }),
        {
          module: 'HelloWorldIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
          taskType: task.type,
        },
      );
    }

    // Determine what type of task to run
    if (task.type === 'start') {
      if (this.logger) {
        this.logger.logWithContext(helloWorldLogs.runTaskRoutedStart, {
          module: 'HelloWorldIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
        });
      }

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

      if (this.logger) {
        this.logger.logWithContext(helloWorldLogs.greetingGenerated, {
          module: 'HelloWorldIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
        });
      }
    } else if (task.type === 'helloworld') {
      if (this.logger) {
        this.logger.logWithContext(helloWorldLogs.runTaskRoutedHelloWorld, {
          module: 'HelloWorldIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
        });
      }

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

      if (this.logger) {
        this.logger.logWithContext(helloWorldLogs.greetingGenerated, {
          module: 'HelloWorldIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
        });
      }
    } else if (task.type === 'goodbye') {
      if (this.logger) {
        this.logger.logWithContext(helloWorldLogs.runTaskRoutedGoodbye, {
          module: 'HelloWorldIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
        });
      }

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

      if (this.logger) {
        this.logger.logWithContext(helloWorldLogs.farewellGenerated, {
          module: 'HelloWorldIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
        });
      }
    } else if (this.logger) {
      this.logger.warnWithContext(
        helloWorldLogs.runTaskUnknownType.replace({ taskType: task.type }),
        {
          module: 'HelloWorldIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
          taskType: task.type,
        },
      );
    }

    if (this.logger) {
      this.logger.logWithContext(
        helloWorldLogs.outputCreated.replace({ taskType: task.type }),
        {
          module: 'HelloWorldIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
          taskType: task.type,
          outputCount: output.length,
          taskCount: tasks.length,
        },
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
      body: raw.message || '',
      source: '',
      metadata: { type: raw.type },
      identities: [],
    };
  }
}

// register
export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: HelloWorldIntegration,
  };
};
