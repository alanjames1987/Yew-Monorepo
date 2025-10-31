// @ts-ignore
import { helloWorld } from 'hello-world-npm';

import {
  BaseIntegration,
  BaseAuthCredentials,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
} from '../../_base/main';

export type TaskType = 'helloworld' | 'goodbye';

export class TaskPayload {
  sentence: string;

  constructor(config: TaskPayload) {
    this.sentence = '';

    const { sentence } = config || {};

    if (sentence) {
      this.sentence = sentence;
    }
  }
}

export class Task extends BaseTask {
  type: TaskType;
  payload: TaskPayload;

  constructor(type: TaskType, payload: TaskPayload) {
    super({ type, payload });
    this.type = type;
    this.payload = payload;
  }
}

export class TaskOutput extends BaseTaskOutput {}

export class TaskResult extends BaseTaskResult {
  output: TaskOutput[];
  tasks?: Task[];

  constructor(config?: TaskResult) {
    super();
    this.output = config?.output || [];
    this.tasks = config?.tasks || [];
  }
}

export class AuthCredentials extends BaseAuthCredentials {
  constructor() {
    super();
  }
}

export class Integration extends BaseIntegration {
  constructor(credentials: AuthCredentials) {
    super(credentials);
  }

  // TODO: should this try catch?
  public async initialize(): Promise<void> {}

  public async validateAuthentication(): Promise<boolean> {
    return true;
  }

  public async runTask(task: Task): Promise<any> {
    const output: any[] = [];
    const tasks: Task[] = [];

    // determine what type of task to run
    if (task.type === 'helloworld') {
      output.push({
        code: 200,
      });
      tasks.push(
        new Task('goodbye', {
          sentence: 'goodbye',
        }),
      );
    }

    return new TaskResult({
      output,
      tasks,
    });
  }
}

export const main = async () => {
  return helloWorld();
};

export const IntegrationClass = Integration;

// --- OLD

import * as dotenv from 'dotenv';

dotenv.config();

export const plugin = {
  name: 'hello-world',
  version: '1.0.0',
  register(app: any) {
    console.log('👋 Hello World Integration Registered!');
    // you can use app.use(), app.get(), etc. here if you want to attach to Nest’s app
  },
};
