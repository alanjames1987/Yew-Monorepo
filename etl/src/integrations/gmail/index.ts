import { IntegrationOptions } from '../_lib/options';
import { IntegrationResponse } from '../_lib/response';
import { IntegrationSettings } from '../_lib/settings';

export class Integration {
  constructor(value: IntegrationSettings) {
    Object.assign(this, value);
  }

  public run(data: IntegrationOptions): Promise<IntegrationResponse> {
    return new Promise((resolve, reject) => {
      resolve({
        status: 'success',
        data: {
          test: 'test',
        },
      });
    });
  }
}
