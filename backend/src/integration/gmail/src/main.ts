// updated code

import manifest from '../manifest.json';
import { google, gmail_v1 } from 'googleapis';

import {
  BaseIntegration,
  BaseAuthCredentials,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
  BaseContent,
  Identity,
  IdentityRole,
  asTaskError,
  ContentExistenceChecker,
  ContentStateReader,
  CredentialRefresher,
  IntegrationCredentials,
  IntegrationLogger,
  reservedCredential,
  stringValue,
} from '../../_base/main';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import { gmailLogs } from './gmail.log';

export type GmailTaskType =
  'start' | 'getEmailList' | 'downloadEmail' | 'checkChanges';

export class GmailTaskPayload {
  emailId?: string | null;
  pageToken?: string | null;
  consecutiveEmptyPages?: number; // Track how many consecutive pages had no new emails
  // Stored history id being paged through (checkChanges only)
  historyId?: string | null;

  constructor(config: GmailTaskPayload) {
    this.emailId = config.emailId;
    this.pageToken = config.pageToken;
    this.consecutiveEmptyPages = config.consecutiveEmptyPages || 0;
    this.historyId = config.historyId;
  }
}

// Stored in user_integration.sync_state between syncs
export interface GmailSyncState {
  // The Gmail account's historyId as of the last completed sync - null
  // means the next sync falls back to a full resync (first sync, or the
  // stored id expired).
  historyId?: string | null;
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
    // Omitted for a deleted: true output - a trashed/spammed/hard-deleted
    // message carries no content worth saving, just the id of the row to
    // remove.
    content?: BaseContent;
    timestamp?: Date | null;
    searchableText?: string;
    deleted?: boolean;
  }) {
    super(config);
    this.id = config.id;
    this.content = config.content || {
      title: '',
      body: '',
      source: '',
      metadata: {},
      identities: [],
    };
    this.timestamp = config.timestamp ?? null;
    this.searchableText = config.searchableText || '';
  }
}

export class GmailTaskResult extends BaseTaskResult {
  output: GmailTaskOutput[];
  tasks?: GmailTask[];
  syncState?: GmailSyncState;

  constructor(config?: GmailTaskResult) {
    super();
    this.output = config?.output || [];
    this.tasks = config?.tasks || [];
    if (config?.syncState) {
      this.syncState = config.syncState;
    }
  }
}

export class GmailAuthCredentials extends BaseAuthCredentials {
  // clientId/clientSecret are the app-level Google OAuth credentials. They now
  // live in integration_config (per user, per domain - Trello X3rgINAD) and are
  // injected at runtime as `__integrationConfig`, NOT stored here. Kept optional
  // only for backward compatibility with pre-existing rows that still embed
  // them; new connections store tokens only.
  clientId?: string;
  clientSecret?: string;
  accessToken: string;
  refreshToken: string;

  constructor(credentials: Partial<GmailAuthCredentials>) {
    super();
    const { clientId, clientSecret, accessToken, refreshToken } = credentials;
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.accessToken = accessToken as string;
    this.refreshToken = refreshToken as string;
  }
}

/** An attachment found in a message's MIME parts. */
interface GmailAttachment {
  filename: string;
  mimeType: string | null | undefined;
  attachmentId: string;
  size: number;
}

export class GmailIntegration extends BaseIntegration {
  private oAuth2Client: InstanceType<typeof google.auth.OAuth2>;
  private gmailClient: gmail_v1.Gmail;
  // Read once at construction - refreshCredentials() replaces
  // this.credentials, which would drop __syncState
  private syncState: GmailSyncState;
  // Read once at construction (same reason as syncState) - the per-user,
  // per-domain integration config injected as __integrationConfig (Trello
  // X3rgINAD), holding the Google OAuth clientId/clientSecret.
  private integrationConfig: Record<string, unknown>;

  // ==========================================================================
  // OAuth Static Methods (for unified OAuth flow)
  // ==========================================================================

  /**
   * Generate OAuth authorization URL for Gmail
   */
  static generateAuthorizationUrl(
    redirectUri: string,
    state: string,
    integrationConfig?: Record<string, unknown>,
  ): string {
    // App-level Google OAuth credentials come from the user's integration_config
    // (Trello X3rgINAD) - no environment fallback by design, so the user/company
    // owns their own Google OAuth app and its TOS.
    const clientId = stringValue(integrationConfig?.clientId);
    const clientSecret = stringValue(integrationConfig?.clientSecret);

    if (!clientId || !clientSecret) {
      throw new Error(
        'Gmail is not configured: set your Google OAuth clientId and clientSecret in the integration configuration before connecting.',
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
    integrationConfig?: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const clientId = stringValue(integrationConfig?.clientId);
    const clientSecret = stringValue(integrationConfig?.clientSecret);

    if (!clientId || !clientSecret) {
      throw new Error(
        'Gmail is not configured: set your Google OAuth clientId and clientSecret in the integration configuration before connecting.',
      );
    }

    const oAuth2Client = new google.auth.OAuth2(
      clientId,
      clientSecret,
      redirectUri,
    );

    // Exchange code for tokens
    const { tokens } = await oAuth2Client.getToken(code);

    return { ...tokens };
  }

  /**
   * Validate and structure tokens into GmailAuthCredentials
   */
  static validateTokens(tokens: Record<string, unknown>): GmailAuthCredentials {
    // Validate required fields
    if (!tokens.access_token) {
      throw new Error('Missing access_token in OAuth response');
    }

    if (!tokens.refresh_token) {
      throw new Error(
        'Missing refresh_token in OAuth response - ensure access_type=offline and prompt=consent',
      );
    }

    // Store ONLY the per-user tokens. The app-level clientId/clientSecret live
    // in integration_config now (Trello X3rgINAD), not in user_integration.
    return new GmailAuthCredentials({
      accessToken: stringValue(tokens.access_token),
      refreshToken: stringValue(tokens.refresh_token),
    });
  }

  // ==========================================================================
  // Instance Methods
  // ==========================================================================

  constructor(
    credentials: IntegrationCredentials,
    contentExists?: ContentExistenceChecker,
    credentialService?: CredentialRefresher,
    userIntegrationId?: string,
    logger?: IntegrationLogger,
    contentStateReader?: ContentStateReader,
    manifest?: Partial<IntegrationManifest>,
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
        clientIdLength: stringValue(credentials.clientId)?.length,
        clientIdPrefix: stringValue(credentials.clientId)?.substring(0, 10),
        hasClientSecret: !!credentials.clientSecret,
        clientSecretLength: stringValue(credentials.clientSecret)?.length,
        hasAccessToken: !!credentials.accessToken,
        accessTokenLength: stringValue(credentials.accessToken)?.length,
        hasRefreshToken: !!credentials.refreshToken,
        refreshTokenLength: stringValue(credentials.refreshToken)?.length,
      });
    }

    this.integrationConfig = reservedCredential(
      credentials,
      '__integrationConfig',
    );

    this.oAuth2Client = new google.auth.OAuth2(
      (this.integrationConfig.clientId ||
        this.getCredential('clientId')) as string,
      (this.integrationConfig.clientSecret ||
        this.getCredential('clientSecret')) as string,
    );

    this.gmailClient = google.gmail({
      version: 'v1',
      auth: this.oAuth2Client,
    });

    // This integration's own sync state, as it saved it
    this.syncState = reservedCredential(
      credentials,
      '__syncState',
    ) as GmailSyncState;
  }

  public async initialize(): Promise<void> {
    const accessToken = this.getCredential('accessToken') as string;
    const refreshToken = this.getCredential('refreshToken') as string;
    const clientId = (this.integrationConfig.clientId ||
      this.getCredential('clientId')) as string;
    const clientSecret = (this.integrationConfig.clientSecret ||
      this.getCredential('clientSecret')) as string;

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

    const credentials = {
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
      async (currentCredentials) => {
        const currentCreds = {
          clientId: stringValue(currentCredentials.clientId),
          clientSecret: stringValue(currentCredentials.clientSecret),
          accessToken: stringValue(currentCredentials.accessToken),
          refreshToken: stringValue(currentCredentials.refreshToken),
        };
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

        // Perform actual OAuth refresh with Google. The app-level client creds
        // now come from integration_config (Trello X3rgINAD), captured at
        // construction; fall back to any still embedded in the row for
        // pre-existing connections.
        const clientId =
          stringValue(this.integrationConfig.clientId) || currentCreds.clientId;
        const clientSecret =
          stringValue(this.integrationConfig.clientSecret) ||
          currentCreds.clientSecret;
        const oauth2Client = new google.auth.OAuth2(clientId, clientSecret);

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

          // Store ONLY tokens back to the row - client creds live in
          // integration_config now (Trello X3rgINAD), not user_integration.
          return {
            accessToken: credentials.access_token,
            refreshToken:
              credentials.refresh_token || currentCreds.refreshToken,
          };
        } catch (error) {
          const err = asTaskError(error);
          if (this.logger) {
            this.logger.errorWithContext(
              gmailLogs.errorDuringOAuthTokenRefresh.replace({
                error: err.message,
              }),
              err.stack || '',
              {
                module: 'GmailIntegration',
                method: 'refreshCredentials',
                userIntegrationId: this.userIntegrationId,
                errorMessage: err.message,
                errorCode: err.code,
                errorResponse: err.response?.data,
                errorStatus: err.response?.status,
                errorStatusText: err.response?.statusText,
                errorConfig: {
                  url: err.config?.url,
                  method: err.config?.method,
                  hasData: !!err.config?.data,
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
          accessTokenLength: String(newCredentials.accessToken ?? '').length,
          hasRefreshToken: !!newCredentials.refreshToken,
          refreshTokenLength: String(newCredentials.refreshToken ?? '').length,
        },
      );
    }

    this.credentials = newCredentials;
    this.oAuth2Client.setCredentials({
      access_token: stringValue(newCredentials.accessToken),
      refresh_token: stringValue(newCredentials.refreshToken),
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
  private isAuthError(thrown: unknown): boolean {
    const error = asTaskError(thrown);
    return Boolean(
      error.code === 401 ||
      error.response?.status === 401 ||
      error.message?.includes('invalid_grant') ||
      error.message?.includes('Invalid Credentials'),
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
      // Force re-sync skips incremental mode entirely: ignore the stored
      // historyId and walk the whole mailbox. Note this alone is NOT enough -
      // the full walk still filters out messages we already have, so
      // handleGetEmailList ALSO honors forceRefetch to re-download them (see
      // the contentExists call there). Both layers are required.
      if (this.syncState?.historyId && !this.forceRefetch) {
        if (this.logger) {
          this.logger.logWithContext(gmailLogs.runTaskRoutedStartIncremental, {
            module: 'GmailIntegration',
            method: 'runTask',
            userIntegrationId: this.userIntegrationId,
          });
        }
        // Incremental sync: only what changed since the last stored
        // historyId
        return await this.handleCheckChanges(
          new GmailTask(
            'checkChanges',
            new GmailTaskPayload({
              historyId: this.syncState.historyId,
              pageToken: null,
            }),
          ),
        );
      }

      if (this.logger) {
        this.logger.logWithContext(gmailLogs.runTaskRoutedStartFull, {
          module: 'GmailIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
        });
      }
      // No historyId yet (first sync, or the last one expired): walk the
      // whole mailbox once, same as before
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
    } else if (task.type === 'checkChanges') {
      if (this.logger) {
        this.logger.logWithContext(gmailLogs.runTaskRoutedCheckChanges, {
          module: 'GmailIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
        });
      }
      return await this.handleCheckChanges(task);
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
      // Pagination is stopping early, so this full sync is considered
      // done - capture the current historyId so the next poll goes
      // incremental instead of walking the mailbox again.
      const earlyStopSyncState = await this.captureHistoryId();
      return new GmailTaskResult({
        output,
        tasks,
        ...(earlyStopSyncState ? { syncState: earlyStopSyncState } : {}),
      });
    }

    const query: gmail_v1.Params$Resource$Users$Messages$List = {
      userId: 'me',
      maxResults: 50,
    };

    if (pageToken) {
      query.pageToken = pageToken;
    }

    let isLastPage = true;
    let succeeded = false;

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

      // Check which ones we already have - unless this is a force re-sync, in
      // which case we deliberately treat nothing as "already have" so every
      // message is re-downloaded and re-indexed from source.
      const existingIds = this.forceRefetch
        ? new Set<string>()
        : await this.contentExists(messageIds);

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
        isLastPage = false;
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

      succeeded = true;
    } catch (error) {
      const err = asTaskError(error);
      // If it's a 401 error and we haven't retried yet, refresh credentials and retry
      if (this.isAuthError(error) && retryCount === 0) {
        if (this.logger) {
          this.logger.logWithContext(
            gmailLogs.authErrorDetectedInHandleGetEmailListRetrying,
            {
              module: 'GmailIntegration',
              method: 'handleGetEmailList',
              userIntegrationId: this.userIntegrationId,
              errorMessage: err.message,
              errorCode: err.code,
              errorStatus: err.response?.status,
              errorStatusText: err.response?.statusText,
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
            error: err.message,
          }),
          err.stack || '',
          {
            module: 'GmailIntegration',
            method: 'handleGetEmailList',
            userIntegrationId: this.userIntegrationId,
            errorMessage: err.message,
            errorCode: err.code,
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

    // Only capture historyId once this sync run has genuinely reached its
    // last page - never on a failed call, and never while another
    // getEmailList page is still queued up, or we'd start incremental
    // sync from a point before some pages were ever listed.
    if (succeeded && isLastPage) {
      const finalSyncState = await this.captureHistoryId();
      if (finalSyncState) {
        return new GmailTaskResult({
          output,
          tasks,
          syncState: finalSyncState,
        });
      }
    }

    return new GmailTaskResult({ output, tasks });
  }

  /**
   * Captures the Gmail account's current historyId (via users.getProfile -
   * messages.list itself never returns one), to be stored as this
   * integration's syncState once a full sync completes, so the next poll
   * can go incremental via handleCheckChanges instead of walking the whole
   * mailbox again. Failure here is logged and swallowed, not fatal - the
   * sync that just completed is still good, it just means the next poll
   * does another full sync instead of an incremental one.
   */
  private async captureHistoryId(): Promise<GmailSyncState | undefined> {
    try {
      const profile = await this.gmailClient.users.getProfile({
        userId: 'me',
      });
      const historyId = profile.data.historyId;
      if (!historyId) {
        return undefined;
      }

      if (this.logger) {
        this.logger.logWithContext(
          gmailLogs.historyIdCaptured.replace({ historyId }),
          {
            module: 'GmailIntegration',
            method: 'captureHistoryId',
            userIntegrationId: this.userIntegrationId,
            historyId,
          },
        );
      }

      return { historyId };
    } catch (error) {
      const err = asTaskError(error);
      if (this.logger) {
        this.logger.warnWithContext(
          gmailLogs.errorCapturingHistoryId.replace({
            error: err.message,
          }),
          {
            module: 'GmailIntegration',
            method: 'captureHistoryId',
            userIntegrationId: this.userIntegrationId,
            errorMessage: err.message,
          },
        );
      }
      return undefined;
    }
  }

  /**
   * Checks whether users.history.list failed because startHistoryId is too
   * old (Gmail expires history ids after ~1 week) - Gmail's analogue of
   * Calendar's sync-token-expired 410. Comes back as a 404 ("Requested
   * entity was not found").
   */
  private isHistoryExpiredError(thrown: unknown): boolean {
    const error = asTaskError(thrown);
    return error.code === 404 || error.response?.status === 404;
  }

  /**
   * Incremental sync: lists everything that changed since the stored
   * historyId via Gmail's History API, rather than relisting every
   * message. A hard delete or a trash/spam label addition is a direct
   * delete signal (no download needed); anything else that touches a
   * message's labels, or a brand-new message, just gets redownloaded in
   * full and handed to the existing reconciliation diff - mirroring how
   * Calendar and crawler both just refetch-and-let-reconciliation-diff
   * rather than hand-building a partial update. Gmail message bodies are
   * immutable once sent, so in practice "update" here really means
   * "labels/metadata changed", not content changing.
   */
  private async handleCheckChanges(
    task: GmailTask,
    retryCount: number = 0,
  ): Promise<GmailTaskResult> {
    const output: GmailTaskOutput[] = [];
    const tasks: GmailTask[] = [];
    const { historyId, pageToken } = task.payload;

    if (this.logger) {
      this.logger.logWithContext(gmailLogs.handleCheckChangesStarted, {
        module: 'GmailIntegration',
        method: 'handleCheckChanges',
        userIntegrationId: this.userIntegrationId,
        historyId,
        pageToken,
        retryCount,
      });
    }

    const query: gmail_v1.Params$Resource$Users$History$List = {
      userId: 'me',
      startHistoryId: historyId!,
      historyTypes: [
        'messageAdded',
        'messageDeleted',
        'labelAdded',
        'labelRemoved',
      ],
      maxResults: 100,
    };
    if (pageToken) {
      query.pageToken = pageToken;
    }

    try {
      const response = await this.gmailClient.users.history.list(query);
      const historyRecords = response.data.history || [];

      if (this.logger) {
        this.logger.logWithContext(
          gmailLogs.historyRecordsListed.replace({
            recordCount: historyRecords.length,
          }),
          {
            module: 'GmailIntegration',
            method: 'handleCheckChanges',
            userIntegrationId: this.userIntegrationId,
            recordCount: historyRecords.length,
          },
        );
      }

      const messageIdsToResync = new Set<string>();

      for (const record of historyRecords) {
        for (const deleted of record.messagesDeleted || []) {
          const id = deleted.message?.id;
          if (id) {
            output.push(new GmailTaskOutput({ code: 200, id, deleted: true }));
          }
        }

        for (const added of record.labelsAdded || []) {
          const id = added.message?.id;
          if (!id) {
            continue;
          }
          const labelIds = added.labelIds || [];
          if (labelIds.includes('TRASH') || labelIds.includes('SPAM')) {
            output.push(new GmailTaskOutput({ code: 200, id, deleted: true }));
          } else {
            messageIdsToResync.add(id);
          }
        }

        for (const removed of record.labelsRemoved || []) {
          const id = removed.message?.id;
          if (id) {
            messageIdsToResync.add(id);
          }
        }

        for (const added of record.messagesAdded || []) {
          const id = added.message?.id;
          if (id) {
            messageIdsToResync.add(id);
          }
        }
      }

      // A message can show up both as a delete (e.g. labelsAdded TRASH)
      // and a resync candidate (e.g. labelsRemoved some other label) in
      // the same history page - the delete wins, don't resurrect
      // something that was just deleted.
      const deletedIds = new Set(
        output.filter((o) => o.deleted).map((o) => o.id),
      );
      for (const id of messageIdsToResync) {
        if (deletedIds.has(id)) {
          continue;
        }
        tasks.push(
          new GmailTask(
            'downloadEmail',
            new GmailTaskPayload({ emailId: id, pageToken: null }),
          ),
        );
      }

      if (response.data.nextPageToken) {
        tasks.push(
          new GmailTask(
            'checkChanges',
            new GmailTaskPayload({
              historyId,
              pageToken: response.data.nextPageToken,
            }),
          ),
        );
        return new GmailTaskResult({ output, tasks });
      }

      if (this.logger) {
        this.logger.logWithContext(
          gmailLogs.handleCheckChangesComplete.replace({
            outputCount: output.length,
            taskCount: tasks.length,
          }),
          {
            module: 'GmailIntegration',
            method: 'handleCheckChanges',
            userIntegrationId: this.userIntegrationId,
            outputCount: output.length,
            taskCount: tasks.length,
          },
        );
      }

      return new GmailTaskResult({
        output,
        tasks,
        // Keep the old historyId if Google somehow omits a new one
        syncState: { historyId: response.data.historyId || historyId },
      });
    } catch (error) {
      const err = asTaskError(error);
      // If it's a 401 error and we haven't retried yet, refresh credentials and retry
      if (this.isAuthError(error) && retryCount === 0) {
        if (this.logger) {
          this.logger.logWithContext(
            gmailLogs.authErrorDetectedInHandleCheckChangesRetrying,
            {
              module: 'GmailIntegration',
              method: 'handleCheckChanges',
              userIntegrationId: this.userIntegrationId,
              errorMessage: err.message,
              errorCode: err.code,
              retryCount,
            },
          );
        }
        await this.refreshCredentials();
        return await this.handleCheckChanges(task, retryCount + 1);
      }

      if (this.isHistoryExpiredError(error)) {
        if (this.logger) {
          this.logger.warnWithContext(gmailLogs.historyIdExpired, {
            module: 'GmailIntegration',
            method: 'handleCheckChanges',
            userIntegrationId: this.userIntegrationId,
          });
        }

        // Clear the stored state first, so if the full sync below fails
        // partway the next run starts a full sync again rather than
        // reusing the dead historyId
        return new GmailTaskResult({
          output: [],
          tasks: [
            new GmailTask(
              'getEmailList',
              new GmailTaskPayload({ pageToken: null }),
            ),
          ],
          syncState: { historyId: null },
        });
      }

      if (this.logger) {
        this.logger.errorWithContext(
          gmailLogs.errorFetchingHistory.replace({
            error: err.message,
          }),
          err.stack || '',
          {
            module: 'GmailIntegration',
            method: 'handleCheckChanges',
            userIntegrationId: this.userIntegrationId,
            errorMessage: err.message,
            errorCode: err.code,
            retryCount,
          },
        );
      }

      return new GmailTaskResult({ output, tasks });
    }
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
    } catch (error) {
      const err = asTaskError(error);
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
              errorMessage: err.message,
              errorCode: err.code,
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
            error: err.message,
          }),
          err.stack || '',
          {
            module: 'GmailIntegration',
            method: 'handleDownloadEmail',
            userIntegrationId: this.userIntegrationId,
            emailId,
            errorMessage: err.message,
            retryCount,
          },
        );
      }
      const errorContent: BaseContent = {
        title: 'Error',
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
        identities: [],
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

  private extractSubject(messageData: gmail_v1.Schema$Message): string {
    const headers = messageData.payload?.headers || [];
    const subjectHeader = headers.find(
      (h) => h.name?.toLowerCase() === 'subject',
    );
    return subjectHeader?.value || '';
  }

  private extractFrom(messageData: gmail_v1.Schema$Message): string {
    const headers = messageData.payload?.headers || [];
    const fromHeader = headers.find((h) => h.name?.toLowerCase() === 'from');
    return fromHeader?.value || '';
  }

  private extractTo(messageData: gmail_v1.Schema$Message): string {
    const headers = messageData.payload?.headers || [];
    const toHeader = headers.find((h) => h.name?.toLowerCase() === 'to');
    return toHeader?.value || '';
  }

  private extractCc(messageData: gmail_v1.Schema$Message): string {
    const headers = messageData.payload?.headers || [];
    const ccHeader = headers.find((h) => h.name?.toLowerCase() === 'cc');
    return ccHeader?.value || '';
  }

  /**
   * Extract the email body from the message payload
   * Handles both simple messages and complex multipart MIME structures
   * Prefers HTML content over plain text when available
   */
  private extractBody(messageData: gmail_v1.Schema$Message): string {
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
        const err = asTaskError(error);
        if (this.logger) {
          this.logger.errorWithContext(
            gmailLogs.errorDecodingBase64Body.replace({
              error: err.message,
            }),
            err.stack || '',
            {
              module: 'GmailIntegration',
              method: 'extractBody',
              userIntegrationId: this.userIntegrationId,
              errorMessage: err.message,
            },
          );
        }
        return '';
      }
    };

    // Recursively search for body content in MIME parts
    const findBodyParts = (part: gmail_v1.Schema$MessagePart) => {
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
        part.parts.forEach((subPart) => {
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
      payload.parts.forEach((part) => {
        return findBodyParts(part);
      });
    }

    // Prefer the real text/plain MIME part over HTML - found while tuning
    // search against a real mailbox (2026-11-01):
    // the HTML part is where nav/footer/unsubscribe/tracking-pixel-alt
    // boilerplate actually lives (it exists for visual layout, not
    // content), and stripHtml() only removes tags - it can't remove text
    // that's genuinely present in the HTML's own markup, just cruft that
    // a real text/plain alternative never included in the first place.
    // HTML is still the fallback for messages with no plain-text part at
    // all (stripHtml() cleans it as before).
    return plainTextBody || htmlBody || '';
  }

  private extractAttachments(
    messageData: gmail_v1.Schema$Message,
  ): GmailAttachment[] {
    const attachments: GmailAttachment[] = [];

    const findAttachments = (part: gmail_v1.Schema$MessagePart) => {
      if (part.filename && part.body?.attachmentId) {
        attachments.push({
          filename: part.filename,
          mimeType: part.mimeType,
          attachmentId: part.body.attachmentId,
          size: part.body.size || 0,
        });
      }

      if (part.parts) {
        part.parts.forEach((subPart) => findAttachments(subPart));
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
   * Splits an RFC 5322 address-list header value ("From"/"To"/"Cc") into
   * individual {email, name} pairs. Commas inside a quoted display name
   * (`"Smith, John" <john@example.com>, other@example.com`) must NOT split
   * the list - handled by tracking quote state while scanning, rather than
   * a naive `.split(',')`. Each part then reduces to the bracketed address
   * if present (`<addr>`), or the bare trimmed string otherwise; whatever
   * precedes the bracket (if any), minus surrounding quotes, is the display
   * name. Deliberately hand-rolled rather than a new dependency - good
   * enough for identity-field exact matching, not a full RFC 5322 parser
   * (e.g. doesn't handle nested comments or folded whitespace).
   */
  private parseAddressList(
    headerValue: string,
  ): { email: string; name: string | null }[] {
    if (!headerValue) {
      return [];
    }

    const parts: string[] = [];
    let current = '';
    let inQuotes = false;
    for (const char of headerValue) {
      if (char === '"') {
        inQuotes = !inQuotes;
        current += char;
      } else if (char === ',' && !inQuotes) {
        parts.push(current);
        current = '';
      } else {
        current += char;
      }
    }
    if (current.trim()) {
      parts.push(current);
    }

    return parts
      .map((part) => {
        const angleMatch = part.match(/<([^>]+)>/);
        const email = (angleMatch ? angleMatch[1] : part).trim().toLowerCase();
        const namePart = angleMatch
          ? part.slice(0, angleMatch.index).trim()
          : '';
        const name =
          namePart.replace(/^"|"$/g, '').trim().toLowerCase() || null;
        return { email, name };
      })
      .filter((addr) => addr.email);
  }

  /**
   * Map a raw Gmail message into the consistent BaseContent shape.
   * `body` is stripped to plain text - Gmail's extractBody() prefers HTML, but
   * the content contract calls for plain text where feasible. `to`/`cc`
   * both collapse to the `recipient` role - no current query need
   * distinguishes them, see BaseContent.identities.
   */
  public toContent(raw: GmailRawEmail): BaseContent {
    const plainBody = this.stripHtml(raw.body).substring(0, 50000);

    // Each address contributes its own identity entry plus, when a display
    // name is present on the header, a SECOND entry of the same role whose
    // value is the lowercased name - not a separate `name` field on
    // Identity, since the search-side `should` clause only ever term-matches
    // the single `value` field (see search.service.ts). A name-shaped query
    // ("scott axel") can only ever match a nested identities entry, never a
    // name tacked onto the email entry.
    const addressToIdentities = (
      addr: { email: string; name: string | null },
      role: IdentityRole,
    ): Identity[] => [
      { value: addr.email, role },
      ...(addr.name ? [{ value: addr.name, role }] : []),
    ];

    const identities: Identity[] = [
      ...this.parseAddressList(raw.from).flatMap((addr) =>
        addressToIdentities(addr, 'sender'),
      ),
      ...this.parseAddressList(raw.to).flatMap((addr) =>
        addressToIdentities(addr, 'recipient'),
      ),
      ...this.parseAddressList(raw.cc).flatMap((addr) =>
        addressToIdentities(addr, 'recipient'),
      ),
    ];

    return {
      title: raw.subject || '(No Subject)',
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
      identities,
    };
  }

  /**
   * Searchable text = title/body (base default) plus from/to/cc, so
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
    return (
      (value || '')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        // Entity decoding, not just tag stripping - without this, HTML
        // whitespace/layout entities survive as literal noise tokens (e.g.
        // "Facebook &nbsp; &nbsp;&nbsp;&nbsp; Hi ..." - found while tuning
        // search against a real mailbox, 2026-11-01).
        // Only the handful of entities actually common in real HTML email
        // templates - not a general HTML-entity decoder.
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/\s+/g, ' ')
        .trim()
    );
  }
}

// register
export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: GmailIntegration,
  };
};
