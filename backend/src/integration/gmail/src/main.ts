// updated code

import { google, gmail_v1 } from 'googleapis';

import {
  BaseIntegration,
  BaseAuthCredentials,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
} from '../../_base/main';

import {
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
} from '../../../common/config/secrets';

export type GmailTaskType = 'start' | 'getEmailList' | 'downloadEmail';

export class GmailTaskPayload {
  emailId?: string | null;
  pageToken?: string | null;
  consecutiveEmptyPages?: number; // Track how many consecutive pages had no new emails

  constructor(config: GmailTaskPayload) {
    this.emailId = config.emailId;
    this.pageToken = config.pageToken;
    this.consecutiveEmptyPages = config.consecutiveEmptyPages || 0;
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

export interface GmailTaskOutputContent {
  subject: string;
  from: string;
  to: string;
  cc: string;
  body: string;
  threadId: string;
  labelIds: string[];
  hasAttachments: boolean;
  attachmentCount: number;
}

export class GmailTaskOutput extends BaseTaskOutput {
  id: string;
  content: GmailTaskOutputContent;
  timestamp: Date | null;
  searchableText: string;

  constructor(config: {
    code: number;
    id: string;
    content: GmailTaskOutputContent;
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

  // ==========================================================================
  // OAuth Static Methods (for unified OAuth flow)
  // ==========================================================================

  /**
   * Generate OAuth authorization URL for Gmail
   */
  static generateAuthorizationUrl(redirectUri: string, state: string): string {
    const clientId = GOOGLE_CLIENT_ID;
    const clientSecret = GOOGLE_CLIENT_SECRET;

    if (!clientId || !clientSecret) {
      throw new Error(
        'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set in environment variables',
      );
    }

    const oAuth2Client = new google.auth.OAuth2(
      clientId,
      clientSecret,
      redirectUri,
    );

    // Generate authorization URL with required Gmail scopes
    const authUrl = oAuth2Client.generateAuthUrl({
      access_type: 'offline', // Required to get refresh token
      prompt: 'consent', // Force consent screen to ensure refresh token
      scope: [
        'https://www.googleapis.com/auth/gmail.readonly',
        'https://www.googleapis.com/auth/gmail.labels',
      ],
      state,
    });

    return authUrl;
  }

  /**
   * Exchange authorization code for access and refresh tokens
   */
  static async exchangeCodeForTokens(
    code: string,
    redirectUri: string,
  ): Promise<Record<string, any>> {
    const clientId = GOOGLE_CLIENT_ID;
    const clientSecret = GOOGLE_CLIENT_SECRET;

    if (!clientId || !clientSecret) {
      throw new Error(
        'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set in environment variables',
      );
    }

    const oAuth2Client = new google.auth.OAuth2(
      clientId,
      clientSecret,
      redirectUri,
    );

    // Exchange code for tokens
    const { tokens } = await oAuth2Client.getToken(code);

    return tokens;
  }

  /**
   * Validate and structure tokens into GmailAuthCredentials
   */
  static validateTokens(tokens: Record<string, any>): GmailAuthCredentials {
    const clientId = GOOGLE_CLIENT_ID;
    const clientSecret = GOOGLE_CLIENT_SECRET;

    if (!clientId || !clientSecret) {
      throw new Error(
        'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set in environment variables',
      );
    }

    // Validate required fields
    if (!tokens.access_token) {
      throw new Error('Missing access_token in OAuth response');
    }

    if (!tokens.refresh_token) {
      throw new Error(
        'Missing refresh_token in OAuth response - ensure access_type=offline and prompt=consent',
      );
    }

    // Return structured credentials
    return new GmailAuthCredentials({
      clientId,
      clientSecret,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
    });
  }

  // ==========================================================================
  // Instance Methods
  // ==========================================================================

  constructor(
    credentials: GmailAuthCredentials,
    contentExists?: any,
    credentialService?: any,
    userIntegrationId?: string,
  ) {
    super(credentials, contentExists, credentialService, userIntegrationId);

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

  /**
   * Refresh OAuth credentials using the credential service
   * This uses distributed locking to prevent race conditions
   */
  private async refreshCredentials(): Promise<void> {
    if (!this.credentialService || !this.userIntegrationId) {
      throw new Error(
        'Cannot refresh credentials: credentialService or userIntegrationId not provided',
      );
    }

    const newCredentials = await this.credentialService.getOAuthCredentials(
      this.userIntegrationId,
      async (currentCreds: any) => {
        // This callback only executes if we acquired the lock
        // Perform actual OAuth refresh with Google
        const oauth2Client = new google.auth.OAuth2(
          currentCreds.clientId,
          currentCreds.clientSecret,
        );

        oauth2Client.setCredentials({
          refresh_token: currentCreds.refreshToken,
        });

        const { credentials } = await oauth2Client.refreshAccessToken();

        return {
          clientId: currentCreds.clientId,
          clientSecret: currentCreds.clientSecret,
          accessToken: credentials.access_token,
          refreshToken: credentials.refresh_token || currentCreds.refreshToken,
        };
      },
    );

    // Update our local credentials and OAuth client with fresh tokens
    this.credentials = newCredentials;
    this.oAuth2Client.setCredentials({
      access_token: newCredentials.accessToken,
      refresh_token: newCredentials.refreshToken,
    });
  }

  /**
   * Check if error is a 401 authentication error
   */
  private isAuthError(error: any): boolean {
    return (
      error.code === 401 ||
      error.response?.status === 401 ||
      error.message?.includes('invalid_grant') ||
      error.message?.includes('Invalid Credentials')
    );
  }

  public async runTask(task: GmailTask): Promise<GmailTaskResult> {
    if (task.type === 'start') {
      // "start" task initiates a fresh sync from the most recent emails
      // Delegate to getEmailList with no pageToken
      return await this.handleGetEmailList(
        new GmailTask(
          'getEmailList',
          new GmailTaskPayload({ pageToken: null }),
        ),
      );
    } else if (task.type === 'getEmailList') {
      return await this.handleGetEmailList(task);
    } else if (task.type === 'downloadEmail') {
      return await this.handleDownloadEmail(task);
    }

    return new GmailTaskResult({ output: [], tasks: [] });
  }

  private async handleGetEmailList(
    task: GmailTask,
    retryCount: number = 0,
  ): Promise<GmailTaskResult> {
    const output: GmailTaskOutput[] = [];
    const tasks: GmailTask[] = [];
    const { pageToken, consecutiveEmptyPages = 0 } = task.payload;

    // Stop early if we've seen 3 consecutive pages with no new emails
    // This prevents paginating through thousands of old emails on subsequent syncs
    const MAX_EMPTY_PAGES = 3;
    if (consecutiveEmptyPages >= MAX_EMPTY_PAGES) {
      console.log(
        `Stopping pagination after ${MAX_EMPTY_PAGES} consecutive pages with no new emails`,
      );
      return new GmailTaskResult({ output, tasks });
    }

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

      // Get all message IDs
      const messageIds = messages.map((m) => {
        return m.id!;
      });

      // Check which ones we already have
      const existingIds = await this.contentExists(messageIds);

      // Only create tasks for messages we don't have yet
      const newMessages = messages.filter((m) => {
        return !existingIds.has(m.id!);
      });

      for (const message of newMessages) {
        tasks.push(
          new GmailTask(
            'downloadEmail',
            new GmailTaskPayload({
              emailId: message.id,
              pageToken: null,
            }),
          ),
        );
      }

      // Determine if this page had new emails
      const hasNewEmails = newMessages.length > 0;
      const nextEmptyPageCount = hasNewEmails ? 0 : consecutiveEmptyPages + 1;

      // Continue to next page if available
      if (response.data.nextPageToken) {
        tasks.push(
          new GmailTask(
            'getEmailList',
            new GmailTaskPayload({
              emailId: null,
              pageToken: response.data.nextPageToken,
              consecutiveEmptyPages: nextEmptyPageCount,
            }),
          ),
        );
      }
    } catch (error) {
      // If it's a 401 error and we haven't retried yet, refresh credentials and retry
      if (this.isAuthError(error) && retryCount === 0) {
        console.log('Auth error detected, refreshing credentials and retrying');
        await this.refreshCredentials();
        return await this.handleGetEmailList(task, retryCount + 1);
      }

      console.error('Error fetching email list:', error);
    }

    return new GmailTaskResult({ output, tasks });
  }

  private async handleDownloadEmail(
    task: GmailTask,
    retryCount: number = 0,
  ): Promise<GmailTaskResult> {
    const output: GmailTaskOutput[] = [];
    const tasks: GmailTask[] = [];
    const { emailId } = task.payload;

    try {
      const response = await this.gmailClient.users.messages.get({
        userId: 'me',
        id: emailId!,
        format: 'full',
      });

      const subject = this.extractSubject(response.data);
      const from = this.extractFrom(response.data);
      const to = this.extractTo(response.data);
      const cc = this.extractCc(response.data);
      const body = this.extractBody(response.data);
      const attachments = this.extractAttachments(response.data);
      const labelIds = response.data.labelIds || [];
      const threadId = response.data.threadId || '';
      const internalDate = response.data.internalDate
        ? new Date(parseInt(response.data.internalDate))
        : null;

      const content = {
        subject: subject || '(No Subject)',
        from,
        to,
        cc,
        body: body || '',
        threadId,
        labelIds,
        hasAttachments: attachments.length > 0,
        attachmentCount: attachments.length,
      };

      output.push(
        new GmailTaskOutput({
          code: 200,
          id: emailId!,
          timestamp: internalDate,
          content,
          searchableText: this.toSearchableText(content),
        }),
      );
    } catch (error) {
      // If it's a 401 error and we haven't retried yet, refresh credentials and retry
      if (this.isAuthError(error) && retryCount === 0) {
        console.log(
          `Auth error detected while downloading email ${emailId}, refreshing credentials and retrying`,
        );
        await this.refreshCredentials();
        return await this.handleDownloadEmail(task, retryCount + 1);
      }

      console.error(`Error downloading email ${emailId}:`, error);
      const errorContent = {
        subject: 'Error',
        from: '',
        to: '',
        cc: '',
        body: 'Failed to download email',
        threadId: '',
        labelIds: [],
        hasAttachments: false,
        attachmentCount: 0,
      };

      output.push(
        new GmailTaskOutput({
          code: 500,
          id: emailId!,
          timestamp: null,
          content: errorContent,
          searchableText: this.toSearchableText(errorContent),
        }),
      );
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

  private extractTo(messageData: any): string {
    const headers = messageData.payload?.headers || [];
    const toHeader = headers.find((h: any) => h.name.toLowerCase() === 'to');
    return toHeader?.value || '';
  }

  private extractCc(messageData: any): string {
    const headers = messageData.payload?.headers || [];
    const ccHeader = headers.find((h: any) => h.name.toLowerCase() === 'cc');
    return ccHeader?.value || '';
  }

  /**
   * Extract the email body from the message payload
   * Handles both simple messages and complex multipart MIME structures
   * Prefers HTML content over plain text when available
   */
  private extractBody(messageData: any): string {
    if (!messageData.payload) {
      return '';
    }

    const payload = messageData.payload;
    let htmlBody = '';
    let plainTextBody = '';

    // Helper to decode base64url encoded data
    const decodeBase64 = (data: string): string => {
      if (!data) {
        return '';
      }
      try {
        // Gmail uses base64url encoding (- and _ instead of + and /)
        const base64 = data.replace(/-/g, '+').replace(/_/g, '/');
        return Buffer.from(base64, 'base64').toString('utf-8');
      } catch (error) {
        console.error('Error decoding base64 body:', error);
        return '';
      }
    };

    // Recursively search for body content in MIME parts
    const findBodyParts = (part: any) => {
      const mimeType = part.mimeType?.toLowerCase() || '';

      // Check if this part has body data
      if (part.body?.data) {
        if (mimeType === 'text/html') {
          htmlBody = decodeBase64(part.body.data);
        } else if (mimeType === 'text/plain') {
          plainTextBody = decodeBase64(part.body.data);
        }
      }

      // Recursively search nested parts
      if (part.parts) {
        part.parts.forEach((subPart: any) => {
          return findBodyParts(subPart);
        });
      }
    };

    // Handle simple message (body directly on payload)
    if (payload.body?.data) {
      const mimeType = payload.mimeType?.toLowerCase() || '';
      if (mimeType === 'text/html') {
        htmlBody = decodeBase64(payload.body.data);
      } else if (mimeType === 'text/plain') {
        plainTextBody = decodeBase64(payload.body.data);
      }
    }

    // Handle multipart message (body in parts array)
    if (payload.parts) {
      payload.parts.forEach((part: any) => {
        return findBodyParts(part);
      });
    }

    // Prefer HTML body over plain text (HTML usually has richer content)
    // Return plain text as fallback
    return htmlBody || plainTextBody || '';
  }

  private extractAttachments(messageData: any): any[] {
    const attachments: any[] = [];

    const findAttachments = (part: any) => {
      if (part.filename && part.body?.attachmentId) {
        attachments.push({
          filename: part.filename,
          mimeType: part.mimeType,
          attachmentId: part.body.attachmentId,
          size: part.body.size || 0,
        });
      }

      if (part.parts) {
        part.parts.forEach((subPart: any) => findAttachments(subPart));
      }
    };

    if (messageData.payload) {
      findAttachments(messageData.payload);
    }

    return attachments;
  }

  public async shutdown(): Promise<void> {
    if (this.oAuth2Client) {
      this.oAuth2Client.setCredentials({});
    }
  }

  /**
   * Transform Gmail content into searchable text
   * Concatenates subject, from, to, cc, and body for full-text search
   */
  public toSearchableText(content: GmailTaskOutputContent): string {
    return [
      content.subject || '',
      content.from || '',
      content.to || '',
      content.cc || '',
      content.body || '',
    ]
      .join(' ')
      .trim()
      .substring(0, 50000);
  }
}

// register
export const integration = () => {
  return {
    manifest: require('../manifest.json'),
    Integration: GmailIntegration,
  };
};
