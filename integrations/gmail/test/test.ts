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

  it('should validate Gmail authentication', async () => {
    const isValid = await integration.validateAuthentication();
    expect(isValid).toBe(true);
  });

  it.skip('should return a list of email download tasks when getting email list', async () => {
    const task = new GmailTask('getEmailList', new GmailTaskPayload('INBOX'));

    const result = await integration.runTask(task);

    expect(result).toHaveProperty('output');
    expect(result).toHaveProperty('tasks');
    expect(result.output).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 200,
          message: expect.stringContaining('Found'),
          count: expect.any(Number),
          hasNextPage: expect.any(Boolean),
        }),
      ]),
    );

    // Should create download tasks for each email found
    if (result.tasks && result.tasks.length > 0) {
      expect(result.tasks[0]).toEqual(
        expect.objectContaining({
          type: 'downloadEmail',
          payload: expect.objectContaining({
            label: 'INBOX',
            emailId: expect.any(String),
          }),
        }),
      );
    }
  });

  it.skip('should download an email from Gmail', async () => {
    // First get email list to have a valid email ID
    const listTask = new GmailTask(
      'getEmailList',
      new GmailTaskPayload('INBOX'),
    );
    const listResult = await integration.runTask(listTask);

    // Skip test if no emails found
    if (!listResult.tasks || listResult.tasks.length === 0) {
      console.log('No emails found in INBOX, skipping download test');
      return;
    }

    const downloadTask = listResult.tasks.find(
      (t) => t.type === 'downloadEmail',
    );
    if (!downloadTask) {
      console.log('No download tasks generated, skipping download test');
      return;
    }

    const result = await integration.runTask(downloadTask);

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

  it.skip('should handle invalid label gracefully', async () => {
    const task = new GmailTask(
      'getEmailList',
      new GmailTaskPayload('INVALID_LABEL'),
    );

    const result = await integration.runTask(task);

    expect(result).toEqual({
      output: [],
      tasks: [],
    });
  });

  it.skip('should handle missing email ID for download', async () => {
    const task = new GmailTask(
      'downloadEmail',
      new GmailTaskPayload('INBOX', ''),
    );

    const result = await integration.runTask(task);

    expect(result).toEqual({
      output: [
        {
          code: 400,
          error: 'Email ID is required for download',
        },
      ],
      tasks: [],
    });
  });

  it.skip('should handle non-existent email ID', async () => {
    const task = new GmailTask(
      'downloadEmail',
      new GmailTaskPayload('INBOX', 'non-existent-id'),
    );

    const result = await integration.runTask(task);

    expect(result).toEqual({
      output: [
        expect.objectContaining({
          code: 500,
          id: 'non-existent-id',
          error: 'Failed to download email',
        }),
      ],
      tasks: [],
    });
  });

  // it.skip('should create pagination task when there are more emails', async () => {
  //   const task = new GmailTask('getEmailList', new GmailTaskPayload('INBOX'));

  //   const result = await integration.runTask(task);

  //   // If there's a next page, should create a pagination task
  //   if (result.output.some((o) => o.hasNextPage)) {
  //     const paginationTask = result.tasks?.find(
  //       (t) => t.type === 'getEmailList' && t.payload.pageToken,
  //     );

  //     expect(paginationTask).toEqual(
  //       expect.objectContaining({
  //         type: 'getEmailList',
  //         payload: expect.objectContaining({
  //           label: 'INBOX',
  //           pageToken: expect.any(String),
  //         }),
  //       }),
  //     );
  //   }
  // });
});
