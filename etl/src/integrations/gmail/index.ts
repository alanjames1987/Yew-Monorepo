import { TaskPayload } from '../../../../_payloads/src/task.payload';

import { IntegrationResponse } from '../_lib/response';
import { IntegrationSettings } from '../_lib/settings';

export class Integration {
  constructor(value: IntegrationSettings) {
    Object.assign(this, value);
  }

  public getIds(payload: TaskPayload): Promise<IntegrationResponse> {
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

  public getMessages(payload: TaskPayload): Promise<IntegrationResponse> {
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
