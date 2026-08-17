// updated code

import { google, gmail_v1 } from 'googleapis';

import {
  BaseIntegration,
  BaseAuthCredentials,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
  BaseContent,
} from '../../_base/main';
import { gmailLogs } from './gmail.log';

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

// Raw fields extracted from the Gmail API message payload, before mapping into
// the consistent BaseContent shape via toContent().
export interface GmailRawEmail {
  id: string;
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
    logger?: any,
    contentStateReader?: any,
    manifest?: any,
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
      this.logger.logWithContext(gmailLogs.constructorCalled, {
        module: 'GmailIntegration',
        method: 'constructor',
        userIntegrationId,
        hasCredentialService: !!credentialService,
        hasLogger: !!logger,
        hasClientId: !!credentials.clientId,
        clientIdLength: credentials.clientId?.length,
        clientIdPrefix: credentials.clientId?.substring(0, 10),
        hasClientSecret: !!credentials.clientSecret,
        clientSecretLength: credentials.clientSecret?.length,
        hasAccessToken: !!credentials.accessToken,
        accessTokenLength: credentials.accessToken?.length,
        hasRefreshToken: !!credentials.refreshToken,
        refreshTokenLength: credentials.refreshToken?.length,
      });
    }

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
    const refreshToken = this.getCredential('refreshToken') as string;
    const clientId = this.getCredential('clientId') as string;
    const clientSecret = this.getCredential('clientSecret') as string;

    if (this.logger) {
      this.logger.logWithContext(gmailLogs.initializeCalled, {
        module: 'GmailIntegration',
        method: 'initialize',
        userIntegrationId: this.userIntegrationId,
        hasAccessToken: !!accessToken,
        accessTokenLength: accessToken?.length,
        accessTokenPrefix: accessToken?.substring(0, 10),
        hasRefreshToken: !!refreshToken,
        refreshTokenLength: refreshToken?.length,
        refreshTokenPrefix: refreshToken?.substring(0, 10),
        hasClientId: !!clientId,
        clientIdLength: clientId?.length,
        clientIdPrefix: clientId?.substring(0, 10),
        hasClientSecret: !!clientSecret,
        clientSecretLength: clientSecret?.length,
      });
    }

    if (!accessToken) {
      if (this.logger) {
        this.logger.warnWithContext(
          gmailLogs.noAccessTokenFoundDuringInitialization,
          {
            module: 'GmailIntegration',
            method: 'initialize',
            userIntegrationId: this.userIntegrationId,
          },
        );
      }
      return;
    }

    const credentials: any = {
      access_token: accessToken,
      refresh_token: refreshToken,
    };

    if (this.logger) {
      this.logger.logWithContext(gmailLogs.settingCredentialsOnOAuth2Client, {
        module: 'GmailIntegration',
        method: 'initialize',
        userIntegrationId: this.userIntegrationId,
      });
    }
    this.oAuth2Client.setCredentials(credentials);
  }

  public async validateAuthentication(): Promise<boolean> {
    try {
      await this.initialize();

      await this.gmailClient.users.labels.list({
        userId: 'me',
      });
      if (this.logger) {
        this.logger.logWithContext(
          gmailLogs.authenticationValidationSucceeded,
          {
            module: 'GmailIntegration',
            method: 'validateAuthentication',
            userIntegrationId: this.userIntegrationId,
          },
        );
      }
      return true;
    } catch (err) {
      if (this.logger) {
        this.logger.errorWithContext(
          gmailLogs.authenticationValidationFailed.replace({
            error: err instanceof Error ? err.message : String(err),
          }),
          err instanceof Error ? err.stack || '' : String(err),
          {
            module: 'GmailIntegration',
            method: 'validateAuthentication',
            userIntegrationId: this.userIntegrationId,
            errorMessage: err instanceof Error ? err.message : String(err),
          },
        );
      }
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

    if (this.logger) {
      this.logger.logWithContext(gmailLogs.startingCredentialRefresh, {
        module: 'GmailIntegration',
        method: 'refreshCredentials',
        userIntegrationId: this.userIntegrationId,
      });
    }

    const newCredentials = await this.credentialService.getOAuthCredentials(
      this.userIntegrationId,
      async (currentCreds: any) => {
        // This callback only executes if we acquired the lock
        // Log credential structure (redact sensitive values)
        if (this.logger) {
          this.logger.logWithContext(gmailLogs.currentCredentialsStructure, {
            module: 'GmailIntegration',
            method: 'refreshCredentials',
            userIntegrationId: this.userIntegrationId,
            hasClientId: !!currentCreds.clientId,
            clientIdLength: currentCreds.clientId?.length,
            clientIdPrefix: currentCreds.clientId?.substring(0, 10),
            hasClientSecret: !!currentCreds.clientSecret,
            clientSecretLength: currentCreds.clientSecret?.length,
            hasAccessToken: !!currentCreds.accessToken,
            accessTokenLength: currentCreds.accessToken?.length,
            hasRefreshToken: !!currentCreds.refreshToken,
            refreshTokenLength: currentCreds.refreshToken?.length,
            refreshTokenPrefix: currentCreds.refreshToken?.substring(0, 10),
          });
        }

        // Perform actual OAuth refresh with Google
        const oauth2Client = new google.auth.OAuth2(
          currentCreds.clientId,
          currentCreds.clientSecret,
        );

        if (this.logger) {
          this.logger.logWithContext(gmailLogs.oauth2ClientCreated, {
            module: 'GmailIntegration',
            method: 'refreshCredentials',
            userIntegrationId: this.userIntegrationId,
            clientIdMatch: oauth2Client._clientId === currentCreds.clientId,
            clientSecretMatch:
              oauth2Client._clientSecret === currentCreds.clientSecret,
          });
        }

        oauth2Client.setCredentials({
          refresh_token: currentCreds.refreshToken,
        });

        if (this.logger) {
          this.logger.logWithContext(
            gmailLogs.attemptingToRefreshAccessTokenWithGoogleApi,
            {
              module: 'GmailIntegration',
              method: 'refreshCredentials',
              userIntegrationId: this.userIntegrationId,
            },
          );
        }

        try {
          const { credentials } = await oauth2Client.refreshAccessToken();

          if (this.logger) {
            this.logger.logWithContext(
              gmailLogs.successfullyRefreshedAccessToken,
              {
                module: 'GmailIntegration',
                method: 'refreshCredentials',
                userIntegrationId: this.userIntegrationId,
                hasAccessToken: !!credentials.access_token,
                hasRefreshToken: !!credentials.refresh_token,
                hasExpiryDate: !!credentials.expiry_date,
                expiryDate: credentials.expiry_date,
                scope: credentials.scope,
                tokenType: credentials.token_type,
              },
            );
          }

          return {
            clientId: currentCreds.clientId,
            clientSecret: currentCreds.clientSecret,
            accessToken: credentials.access_token,
            refreshToken:
              credentials.refresh_token || currentCreds.refreshToken,
          };
        } catch (error: any) {
          if (this.logger) {
            this.logger.errorWithContext(
              gmailLogs.errorDuringOAuthTokenRefresh.replace({
                error: error.message,
              }),
              error.stack || '',
              {
                module: 'GmailIntegration',
                method: 'refreshCredentials',
                userIntegrationId: this.userIntegrationId,
                errorMessage: error.message,
                errorCode: error.code,
                errorResponse: error.response?.data,
                errorStatus: error.response?.status,
                errorStatusText: error.response?.statusText,
                errorConfig: {
                  url: error.config?.url,
                  method: error.config?.method,
                  hasData: !!error.config?.data,
                },
              },
            );
          }
          throw error;
        }
      },
    );

    // Update our local credentials and OAuth client with fresh tokens
    if (this.logger) {
      this.logger.logWithContext(
        gmailLogs.updatingLocalCredentialsWithRefreshedTokens,
        {
          module: 'GmailIntegration',
          method: 'refreshCredentials',
          userIntegrationId: this.userIntegrationId,
          hasAccessToken: !!newCredentials.accessToken,
          accessTokenLength: newCredentials.accessToken?.length,
          hasRefreshToken: !!newCredentials.refreshToken,
          refreshTokenLength: newCredentials.refreshToken?.length,
        },
      );
    }

    this.credentials = newCredentials;
    this.oAuth2Client.setCredentials({
      access_token: newCredentials.accessToken,
      refresh_token: newCredentials.refreshToken,
    });

    if (this.logger) {
      this.logger.logWithContext(gmailLogs.credentialRefreshComplete, {
        module: 'GmailIntegration',
        method: 'refreshCredentials',
        userIntegrationId: this.userIntegrationId,
      });
    }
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
    if (this.logger) {
      this.logger.logWithContext(
        gmailLogs.runTaskReceived.replace({ taskType: task.type }),
        {
          module: 'GmailIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
          taskType: task.type,
        },
      );
    }

    if (task.type === 'start') {
      if (this.logger) {
        this.logger.logWithContext(gmailLogs.runTaskRoutedStart, {
          module: 'GmailIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
        });
      }
      // "start" task initiates a fresh sync from the most recent emails
      // Delegate to getEmailList with no pageToken
      return await this.handleGetEmailList(
        new GmailTask(
          'getEmailList',
          new GmailTaskPayload({ pageToken: null }),
        ),
      );
    } else if (task.type === 'getEmailList') {
      if (this.logger) {
        this.logger.logWithContext(gmailLogs.runTaskRoutedGetEmailList, {
          module: 'GmailIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
        });
      }
      return await this.handleGetEmailList(task);
    } else if (task.type === 'downloadEmail') {
      if (this.logger) {
        this.logger.logWithContext(gmailLogs.runTaskRoutedDownloadEmail, {
          module: 'GmailIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
        });
      }
      return await this.handleDownloadEmail(task);
    }

    if (this.logger) {
      this.logger.warnWithContext(
        gmailLogs.runTaskUnknownType.replace({ taskType: task.type }),
        {
          module: 'GmailIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
          taskType: task.type,
        },
      );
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

    if (this.logger) {
      this.logger.logWithContext(gmailLogs.handleGetEmailListStarted, {
        module: 'GmailIntegration',
        method: 'handleGetEmailList',
        userIntegrationId: this.userIntegrationId,
        pageToken,
        consecutiveEmptyPages,
        retryCount,
      });
    }

    // Stop early if we've seen 3 consecutive pages with no new emails
    // This prevents paginating through thousands of old emails on subsequent syncs
    const MAX_EMPTY_PAGES = 3;
    if (consecutiveEmptyPages >= MAX_EMPTY_PAGES) {
      if (this.logger) {
        this.logger.logWithContext(
          gmailLogs.stoppingPaginationAfterConsecutivePagesWithNoNewEmails.replace(
            {
              maxEmptyPages: MAX_EMPTY_PAGES,
            },
          ),
          {
            module: 'GmailIntegration',
            method: 'handleGetEmailList',
            userIntegrationId: this.userIntegrationId,
            consecutiveEmptyPages,
            maxEmptyPages: MAX_EMPTY_PAGES,
          },
        );
      }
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

      if (this.logger) {
        this.logger.logWithContext(
          gmailLogs.messagesListed.replace({
            messageCount: messages.length,
          }),
          {
            module: 'GmailIntegration',
            method: 'handleGetEmailList',
            userIntegrationId: this.userIntegrationId,
            messageCount: messages.length,
            pageToken,
          },
        );
      }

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

      if (this.logger) {
        this.logger.logWithContext(
          gmailLogs.downloadTasksEnqueued.replace({
            taskCount: newMessages.length,
          }),
          {
            module: 'GmailIntegration',
            method: 'handleGetEmailList',
            userIntegrationId: this.userIntegrationId,
            taskCount: newMessages.length,
          },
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

        if (this.logger) {
          this.logger.logWithContext(
            gmailLogs.nextPageTaskEnqueued.replace({
              pageToken: response.data.nextPageToken,
            }),
            {
              module: 'GmailIntegration',
              method: 'handleGetEmailList',
              userIntegrationId: this.userIntegrationId,
              pageToken: response.data.nextPageToken,
            },
          );
        }
      }
    } catch (error: any) {
      // If it's a 401 error and we haven't retried yet, refresh credentials and retry
      if (this.isAuthError(error) && retryCount === 0) {
        if (this.logger) {
          this.logger.logWithContext(
            gmailLogs.authErrorDetectedInHandleGetEmailListRetrying,
            {
              module: 'GmailIntegration',
              method: 'handleGetEmailList',
              userIntegrationId: this.userIntegrationId,
              errorMessage: error.message,
              errorCode: error.code,
              errorStatus: error.response?.status,
              errorStatusText: error.response?.statusText,
              retryCount,
            },
          );
        }
        await this.refreshCredentials();
        return await this.handleGetEmailList(task, retryCount + 1);
      }

      if (this.logger) {
        this.logger.errorWithContext(
          gmailLogs.errorFetchingEmailList.replace({
            error: error.message,
          }),
          error.stack || '',
          {
            module: 'GmailIntegration',
            method: 'handleGetEmailList',
            userIntegrationId: this.userIntegrationId,
            errorMessage: error.message,
            errorCode: error.code,
            retryCount,
          },
        );
      }
    }

    if (this.logger) {
      this.logger.logWithContext(
        gmailLogs.handleGetEmailListComplete.replace({
          outputCount: output.length,
          taskCount: tasks.length,
        }),
        {
          module: 'GmailIntegration',
          method: 'handleGetEmailList',
          userIntegrationId: this.userIntegrationId,
          outputCount: output.length,
          taskCount: tasks.length,
        },
      );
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

    if (this.logger) {
      this.logger.logWithContext(
        gmailLogs.handleDownloadEmailStarted.replace({ emailId }),
        {
          module: 'GmailIntegration',
          method: 'handleDownloadEmail',
          userIntegrationId: this.userIntegrationId,
          emailId,
          retryCount,
        },
      );
    }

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

      const raw: GmailRawEmail = {
        id: emailId!,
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

      const content = this.toContent(raw);

      output.push(
        new GmailTaskOutput({
          code: 200,
          id: emailId!,
          timestamp: internalDate,
          content,
          searchableText: this.toSearchableText(content),
        }),
      );

      if (this.logger) {
        this.logger.logWithContext(gmailLogs.downloadEmailSucceeded, {
          module: 'GmailIntegration',
          method: 'handleDownloadEmail',
          userIntegrationId: this.userIntegrationId,
          emailId,
        });
      }
    } catch (error: any) {
      // If it's a 401 error and we haven't retried yet, refresh credentials and retry
      if (this.isAuthError(error) && retryCount === 0) {
        if (this.logger) {
          this.logger.logWithContext(
            gmailLogs.authErrorDetectedWhileDownloadingEmailRetrying,
            {
              module: 'GmailIntegration',
              method: 'handleDownloadEmail',
              userIntegrationId: this.userIntegrationId,
              emailId,
              errorMessage: error.message,
              errorCode: error.code,
              retryCount,
            },
          );
        }
        await this.refreshCredentials();
        return await this.handleDownloadEmail(task, retryCount + 1);
      }

      if (this.logger) {
        this.logger.errorWithContext(
          gmailLogs.errorDownloadingEmail.replace({
            error: error.message,
          }),
          error.stack || '',
          {
            module: 'GmailIntegration',
            method: 'handleDownloadEmail',
            userIntegrationId: this.userIntegrationId,
            emailId,
            errorMessage: error.message,
            retryCount,
          },
        );
      }
      const errorContent: BaseContent = {
        title: 'Error',
        summary: 'Failed to download email',
        body: 'Failed to download email',
        source: `https://mail.google.com/mail/u/0/#inbox/${emailId}`,
        metadata: {
          from: '',
          to: '',
          cc: '',
          threadId: '',
          labelIds: [],
          hasAttachments: false,
          attachmentCount: 0,
        },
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

    if (this.logger) {
      this.logger.logWithContext(
        gmailLogs.handleDownloadEmailComplete.replace({
          emailId,
          outputCount: output.length,
          taskCount: tasks.length,
        }),
        {
          module: 'GmailIntegration',
          method: 'handleDownloadEmail',
          userIntegrationId: this.userIntegrationId,
          emailId,
          outputCount: output.length,
          taskCount: tasks.length,
        },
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
      } catch (error: any) {
        if (this.logger) {
          this.logger.errorWithContext(
            gmailLogs.errorDecodingBase64Body.replace({
              error: error.message,
            }),
            error.stack || '',
            {
              module: 'GmailIntegration',
              method: 'extractBody',
              userIntegrationId: this.userIntegrationId,
              errorMessage: error.message,
            },
          );
        }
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
   * Map a raw Gmail message into the consistent BaseContent shape.
   * `body` is stripped to plain text - Gmail's extractBody() prefers HTML, but
   * the content contract calls for plain text where feasible.
   */
  public toContent(raw: GmailRawEmail): BaseContent {
    const plainBody = this.stripHtml(raw.body).substring(0, 50000);

    return {
      title: raw.subject || '(No Subject)',
      summary: plainBody.slice(0, 200),
      body: plainBody,
      source: `https://mail.google.com/mail/u/0/#inbox/${raw.id}`,
      metadata: {
        from: raw.from,
        to: raw.to,
        cc: raw.cc,
        threadId: raw.threadId,
        labelIds: raw.labelIds,
        hasAttachments: raw.hasAttachments,
        attachmentCount: raw.attachmentCount,
      },
    };
  }

  /**
   * Searchable text = title/summary/body (base default) plus from/to/cc, so
   * emails stay searchable by sender/recipient even though those live in
   * metadata, not body.
   */
  public toSearchableText(content: BaseContent): string {
    const { from, to, cc } = content.metadata || {};
    return [super.toSearchableText(content), from, to, cc]
      .filter(Boolean)
      .join(' ')
      .trim()
      .substring(0, 50000);
  }

  private stripHtml(value: string): string {
    return (value || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
}

// register
export const integration = () => {
  return {
    manifest: require('../manifest.json'),
    Integration: GmailIntegration,
  };
};
