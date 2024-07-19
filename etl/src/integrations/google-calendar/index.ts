import { TaskPayload } from '../../../../_payloads/src/task.payload';

import { IntegrationResponse } from '../_lib/response';
import { IntegrationSettings } from '../_lib/settings';

export class Integration {
  private channel: any;
  private queue: any;

  constructor(value: IntegrationSettings) {
    Object.assign(this, value);
  }

  // TODO: add a better data type for value
  public configure(value: any) {
    this.channel = value.channel;
    this.queue = value.queue;
  }

  public run(payload: TaskPayload): Promise<IntegrationResponse> {
    console.log(`running integration ${payload.integration}`);
    console.log(`for payload ${payload.id}`);
    console.log(`for user ${payload.userId}`);
    return new Promise((resolve) => {
      resolve({
        status: 'success',
        data: {
          test: 'test',
        },
      });
    });
  }
}
