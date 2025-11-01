// @ts-ignore
import { helloWorld } from 'hello-world-npm';

import {
  BaseIntegration,
  BaseAuthCredentials,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
} from '../../_base/main';

export type HelloWorldTaskType = 'helloworld' | 'goodbye';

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

export class HelloWorldTaskOutput extends BaseTaskOutput {}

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
  constructor(credentials: HelloWorldAuthCredentials) {
    super(credentials);
  }

  // TODO: should this try catch?
  public async initialize(): Promise<void> {}

  public async validateAuthentication(): Promise<boolean> {
    return true;
  }

  public async runTask(task: HelloWorldTask): Promise<any> {
    const output: any[] = [];
    const tasks: HelloWorldTask[] = [];

    // determine what type of task to run
    if (task.type === 'helloworld') {
      output.push({
        code: 200,
      });
      tasks.push(
        new HelloWorldTask('goodbye', {
          sentence: helloWorld(),
        }),
      );
    }

    return new HelloWorldTaskResult({
      output,
      tasks,
    });
  }
}

// register
export const integration = () => {
  return {
    manifest: require('../manifest.json'),
    Integration: HelloWorldIntegration,
  };
};
