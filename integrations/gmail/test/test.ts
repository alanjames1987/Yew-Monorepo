import * as path from 'path';
import * as dotenv from 'dotenv';

import {
  GmailIntegration,
  GmailAuthCredentials,
  GmailTask,
  GmailTaskPayload,
} from '../src/main';

dotenv.config({
  path: path.resolve(__dirname, '../.env'),
  // override to get USER to work
  // otherwise the logged in system user will be used
  override: true,
});

describe('Gmail Integration', () => {
  let integration: GmailIntegration;

  beforeAll(async () => {
    const credentials = new GmailAuthCredentials({
      clientId: process.env.GMAIL_CLIENT_ID!,
      clientSecret: process.env.GMAIL_CLIENT_SECRET!,
      refreshToken: process.env.GMAIL_REFRESH_TOKEN!,
      accessToken: process.env.GMAIL_ACCESS_TOKEN || '',
    });

    integration = new GmailIntegration(credentials);

    await integration.initialize();
  });

  afterAll(async () => {
    await integration.shutdown();
  });

  it.skip('should validate Gmail authentication', async () => {
    const isValid = await integration.validateAuthentication();
    expect(isValid).toBe(true);
  });

  it.skip('should return a list of email download tasks when getting email list', async () => {
    const payload = new GmailTaskPayload({
      emailId: null,
      pageToken: null,
    });

    const task = new GmailTask('getEmailList', payload);

    const result = await integration.runTask(task);

    console.log(result);

    for (const task of result.tasks!) {
      console.log(task.type);
      console.log(task.payload);
      console.log('__________________');
    }

    // expect(result).toHaveProperty('output');
    // expect(result).toHaveProperty('tasks');
    // expect(result.output).toEqual(
    //   expect.arrayContaining([
    //     expect.objectContaining({
    //       code: 200,
    //       message: expect.stringContaining('Found'),
    //       count: expect.any(Number),
    //       hasNextPage: expect.any(Boolean),
    //     }),
    //   ]),
    // );

    // Should create download tasks for each email found
    // if (result.tasks && result.tasks.length > 0) {
    //   expect(result.tasks[0]).toEqual(
    //     expect.objectContaining({
    //       type: 'downloadEmail',
    //       payload: expect.objectContaining({
    //         label: 'INBOX',
    //         emailId: expect.any(String),
    //       }),
    //     }),
    //   );
    // }
  });

  it('should download an email from Gmail', async () => {
    const payload = new GmailTaskPayload({
      // TODO: replace with another email ID at some point
      emailId: '1992adc00efd018a',
      pageToken: null,
    });

    const task = new GmailTask('downloadEmail', payload);

    const result = await integration.runTask(task);

    expect(result).toEqual({
      output: [
        expect.objectContaining({
          code: 200,
          id: expect.any(String),
          content: expect.any(String),
          size: expect.any(Number),
          threadId: expect.any(String),
          subject: expect.any(String),
          from: expect.any(String),
        }),
      ],
      tasks: [],
    });
  });
});
