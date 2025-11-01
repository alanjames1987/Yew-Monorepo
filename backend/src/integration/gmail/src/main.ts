// updated code

import { google, gmail_v1 } from 'googleapis';

import {
  BaseIntegration,
  BaseAuthCredentials,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
} from '../../_base/main';

export type GmailTaskType = 'getEmailList' | 'downloadEmail';

export class GmailTaskPayload {
  emailId?: string | null;
  pageToken?: string | null;

  constructor(config: GmailTaskPayload) {
    this.emailId = config.emailId;
    this.pageToken = config.pageToken;
  }
}

export class GmailTask extends BaseTask {
  type: GmailTaskType;
  payload: GmailTaskPayload;

  constructor(type: GmailTaskType, payload: GmailTaskPayload) {
    super({ type, payload });
    this.type = type;
    this.payload = payload;
  }
}

export class GmailTaskOutput extends BaseTaskOutput {}

export class GmailTaskResult extends BaseTaskResult {
  output: GmailTaskOutput[];
  tasks?: GmailTask[];

  constructor(config?: GmailTaskResult) {
    super();
    this.output = config?.output || [];
    this.tasks = config?.tasks || [];
  }
}

export class GmailAuthCredentials extends BaseAuthCredentials {
  clientId: string;
  clientSecret: string;
  accessToken: string;
  refreshToken: string;

  constructor(credentials: GmailAuthCredentials) {
    super();
    const { clientId, clientSecret, accessToken, refreshToken } = credentials;
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.accessToken = accessToken;
    this.refreshToken = refreshToken;
  }
}

export class GmailIntegration extends BaseIntegration {
  private oAuth2Client: any;
  private gmailClient: gmail_v1.Gmail;

  constructor(credentials: GmailAuthCredentials) {
    super(credentials);

    this.oAuth2Client = new google.auth.OAuth2(
      this.getCredential('clientId') as string,
      this.getCredential('clientSecret') as string,
    );

    this.gmailClient = google.gmail({
      version: 'v1',
      auth: this.oAuth2Client,
    });
  }

  public async initialize(): Promise<void> {
    const accessToken = this.getCredential('accessToken') as string;

    if (!accessToken) {
      // TODO: add logging
      return;
    }

    const credentials: any = {
      refresh_token: this.getCredential('refreshToken') as string,
    };

    this.oAuth2Client.setCredentials(credentials);
  }

  public async validateAuthentication(): Promise<boolean> {
    try {
      await this.initialize();

      await this.gmailClient.users.labels.list({
        userId: 'me',
      });
      return true;
    } catch (err) {
      // TODO: add logging
      return false;
    }
  }

  public async runTask(task: GmailTask): Promise<GmailTaskResult> {
    const output: any[] = [];
    const tasks: GmailTask[] = [];

    if (task.type === 'getEmailList') {
      const { pageToken } = task.payload;

      const query: any = {
        userId: 'me',
        maxResults: 50,
      };

      if (pageToken) {
        query.pageToken = pageToken;
      }

      try {
        const response = await this.gmailClient.users.messages.list(query);
        const messages = response.data.messages || [];

        for (const message of messages) {
          // TODO: using any for testing
          // TODO: remove this and add correct typing
          const messageData = message as any;

          tasks.push(
            new GmailTask(
              'downloadEmail',
              new GmailTaskPayload({
                emailId: messageData.id,
                pageToken: null,
              }),
            ),
          );
        }

        if (response.data.nextPageToken) {
          tasks.push(
            new GmailTask(
              'getEmailList',
              new GmailTaskPayload({
                emailId: null,
                pageToken: response.data.nextPageToken,
              }),
            ),
          );
        }
      } catch (error) {
        console.error('Error fetching email list:', error);
      }
    } else if (task.type === 'downloadEmail') {
      const { emailId } = task.payload;

      try {
        const response = await this.gmailClient.users.messages.get({
          userId: 'me',
          id: emailId!,
          format: 'full',
        });

        const size = response.data.sizeEstimate || 0;

        // TODO: consider adding createdAt and other dates
        output.push({
          code: 200,
          id: emailId,
          content: response.data.snippet || '',
          size,
          threadId: response.data.threadId,
          subject: this.extractSubject(response.data),
          from: this.extractFrom(response.data),
        });
      } catch (error) {
        console.error(`Error downloading email ${emailId}:`, error);
        output.push({
          code: 500,
          id: emailId,
          error: 'Failed to download email',
        });
      }
    }

    return new GmailTaskResult({ output, tasks });
  }

  private extractSubject(messageData: any): string {
    const headers = messageData.payload?.headers || [];
    const subjectHeader = headers.find(
      (h: any) => h.name.toLowerCase() === 'subject',
    );
    return subjectHeader?.value || '';
  }

  private extractFrom(messageData: any): string {
    const headers = messageData.payload?.headers || [];
    const fromHeader = headers.find(
      (h: any) => h.name.toLowerCase() === 'from',
    );
    return fromHeader?.value || '';
  }

  public async shutdown(): Promise<void> {
    if (this.oAuth2Client) {
      this.oAuth2Client.setCredentials({});
    }
  }
}

// register
export const integration = () => {
  return {
    manifest: require('../manifest.json'),
    Integration: GmailIntegration,
  };
};
