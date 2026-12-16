import manifest from '../manifest.json';
import { google, calendar_v3 } from 'googleapis';

import {
  BaseIntegration,
  BaseAuthCredentials,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
  BaseContent,
  Identity,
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
import { googleCalendarLogs } from './google-calendar.log';

// Only the user's primary calendar is synced for now. Event ids are only
// unique per calendar, so every externalId is prefixed with this.
const CALENDAR_ID = 'primary';

// events.list maximum page size - events come back in full, so one call
// per page is the whole sync cost.
const MAX_RESULTS = 2500;

const MAX_TEXT_LENGTH = 50000;

// How far ahead recurring events are expanded (and any event indexed) when
// user_integration.config.maxFutureDays and the manifest default are both
// missing or invalid - about 6 months
const DEFAULT_MAX_FUTURE_DAYS = 180;

export type GoogleCalendarTaskType =
  'start' | 'listEvents' | 'listChanges' | 'extendWindow';

export class GoogleCalendarTaskPayload {
  pageToken?: string | null;
  // This sync's cutoff (ISO) - fixed in `start`, carried through every page
  timeMax?: string | null;
  // Previous sync's windowEnd (ISO) - where extendWindow starts
  timeMin?: string | null;
  // Stored sync token being paged through (listChanges only)
  syncToken?: string | null;

  constructor(config: GoogleCalendarTaskPayload) {
    this.pageToken = config.pageToken;
    this.timeMax = config.timeMax;
    this.timeMin = config.timeMin;
    this.syncToken = config.syncToken;
  }
}

// Stored in user_integration.sync_state between syncs
export interface GoogleCalendarSyncState {
  // nextSyncToken from the last completed list - null means full sync next
  syncToken?: string | null;
  // The cutoff (ISO) the stored data covers up to
  windowEnd?: string | null;
}

export class GoogleCalendarTask extends BaseTask {
  type: GoogleCalendarTaskType;
  payload: GoogleCalendarTaskPayload;

  constructor(
    type: GoogleCalendarTaskType,
    payload: GoogleCalendarTaskPayload,
  ) {
    super({ type, payload });
    this.type = type;
    this.payload = payload;
  }
}

// A Google Calendar event plus the calendar-level time zone from the
// events.list response, used when an event has no time zone of its own.
export interface GoogleCalendarRawEvent {
  event: calendar_v3.Schema$Event;
  calendarTimeZone: string | null;
}

export class GoogleCalendarTaskOutput extends BaseTaskOutput {
  id: string;
  content: BaseContent;
  timestamp: Date | null;
  searchableText: string;

  constructor(config: {
    code: number;
    id: string;
    // Omitted for a deleted: true output - a cancelled event carries no
    // content worth saving, just the id of the row to remove.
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

export class GoogleCalendarTaskResult extends BaseTaskResult {
  output: GoogleCalendarTaskOutput[];
  tasks?: GoogleCalendarTask[];
  syncState?: GoogleCalendarSyncState;

  constructor(config?: GoogleCalendarTaskResult) {
    super();
    this.output = config?.output || [];
    this.tasks = config?.tasks || [];
    if (config?.syncState) {
      this.syncState = config.syncState;
    }
  }
}

export class GoogleCalendarAuthCredentials extends BaseAuthCredentials {
  // clientId/clientSecret are the app-level Google OAuth credentials. They now
  // live in integration_config (per user, per domain - Trello X3rgINAD) and are
  // injected at runtime as `__integrationConfig`, NOT stored here. Kept optional
  // only for backward compatibility with pre-existing rows that still embed
  // them; new connections store tokens only.
  clientId?: string;
  clientSecret?: string;
  accessToken: string;
  refreshToken: string;

  constructor(credentials: Partial<GoogleCalendarAuthCredentials>) {
    super();
    const { clientId, clientSecret, accessToken, refreshToken } = credentials;
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.accessToken = accessToken as string;
    this.refreshToken = refreshToken as string;
  }
}

/** An organizer or attendee as toContent() stores it in metadata. */
interface GoogleCalendarPerson {
  email: string | null;
  displayName: string | null;
}

export class GoogleCalendarIntegration extends BaseIntegration {
  private oAuth2Client: InstanceType<typeof google.auth.OAuth2>;
  private calendarClient: calendar_v3.Calendar;
  // Read once at construction - refreshCredentials() replaces
  // this.credentials, which would drop __config/__syncState
  private maxFutureDays: number;
  private syncState: GoogleCalendarSyncState;
  // Read once at construction (same reason) - the per-user, per-domain
  // integration config injected as __integrationConfig (Trello X3rgINAD),
  // holding the Google OAuth clientId/clientSecret.
  private integrationConfig: Record<string, unknown>;

  // ==========================================================================
  // OAuth Static Methods (for unified OAuth flow)
  // ==========================================================================

  /**
   * Generate OAuth authorization URL for Google Calendar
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
        'Google Calendar is not configured: set your Google OAuth clientId and clientSecret in the integration configuration before connecting.',
      );
    }

    const oAuth2Client = new google.auth.OAuth2(
      clientId,
      clientSecret,
      redirectUri,
    );

    // Generate authorization URL with the read-only events scope - enough
    // for the primary calendar's events, nothing more
    const authUrl = oAuth2Client.generateAuthUrl({
      access_type: 'offline', // Required to get refresh token
      prompt: 'consent', // Force consent screen to ensure refresh token
      scope: ['https://www.googleapis.com/auth/calendar.events.readonly'],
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
        'Google Calendar is not configured: set your Google OAuth clientId and clientSecret in the integration configuration before connecting.',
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
   * Validate and structure tokens into GoogleCalendarAuthCredentials
   */
  static validateTokens(
    tokens: Record<string, unknown>,
  ): GoogleCalendarAuthCredentials {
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
    return new GoogleCalendarAuthCredentials({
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
      this.logger.logWithContext(googleCalendarLogs.constructorCalled, {
        module: 'GoogleCalendarIntegration',
        method: 'constructor',
        userIntegrationId,
        hasCredentialService: !!credentialService,
        hasLogger: !!logger,
        hasClientId: !!credentials.clientId,
        clientIdLength: stringValue(credentials.clientId)?.length,
        hasClientSecret: !!credentials.clientSecret,
        hasAccessToken: !!credentials.accessToken,
        hasRefreshToken: !!credentials.refreshToken,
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

    this.calendarClient = google.calendar({
      version: 'v3',
      auth: this.oAuth2Client,
    });

    const config = reservedCredential(credentials, '__config');
    this.maxFutureDays = this.parseMaxFutureDays(config.maxFutureDays);
    // This integration's own sync state, as it saved it
    this.syncState = reservedCredential(
      credentials,
      '__syncState',
    ) as GoogleCalendarSyncState;
  }

  public async initialize(): Promise<void> {
    const accessToken = this.getCredential('accessToken') as string;
    const refreshToken = this.getCredential('refreshToken') as string;

    if (this.logger) {
      this.logger.logWithContext(googleCalendarLogs.initializeCalled, {
        module: 'GoogleCalendarIntegration',
        method: 'initialize',
        userIntegrationId: this.userIntegrationId,
        hasAccessToken: !!accessToken,
        hasRefreshToken: !!refreshToken,
      });
    }

    if (!accessToken) {
      if (this.logger) {
        this.logger.warnWithContext(
          googleCalendarLogs.noAccessTokenFoundDuringInitialization,
          {
            module: 'GoogleCalendarIntegration',
            method: 'initialize',
            userIntegrationId: this.userIntegrationId,
          },
        );
      }
      return;
    }

    if (this.logger) {
      this.logger.logWithContext(
        googleCalendarLogs.settingCredentialsOnOAuth2Client,
        {
          module: 'GoogleCalendarIntegration',
          method: 'initialize',
          userIntegrationId: this.userIntegrationId,
        },
      );
    }
    this.oAuth2Client.setCredentials({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
  }

  public async validateAuthentication(): Promise<boolean> {
    try {
      await this.initialize();

      await this.calendarClient.events.list({
        calendarId: CALENDAR_ID,
        maxResults: 1,
      });
      if (this.logger) {
        this.logger.logWithContext(
          googleCalendarLogs.authenticationValidationSucceeded,
          {
            module: 'GoogleCalendarIntegration',
            method: 'validateAuthentication',
            userIntegrationId: this.userIntegrationId,
          },
        );
      }
      return true;
    } catch (err) {
      if (this.logger) {
        this.logger.errorWithContext(
          googleCalendarLogs.authenticationValidationFailed.replace({
            error: err instanceof Error ? err.message : String(err),
          }),
          err instanceof Error ? err.stack || '' : String(err),
          {
            module: 'GoogleCalendarIntegration',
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
      this.logger.logWithContext(googleCalendarLogs.startingCredentialRefresh, {
        module: 'GoogleCalendarIntegration',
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
        // Log credential structure (presence only - never token values)
        if (this.logger) {
          this.logger.logWithContext(
            googleCalendarLogs.currentCredentialsStructure,
            {
              module: 'GoogleCalendarIntegration',
              method: 'refreshCredentials',
              userIntegrationId: this.userIntegrationId,
              hasClientId: !!currentCreds.clientId,
              hasClientSecret: !!currentCreds.clientSecret,
              hasAccessToken: !!currentCreds.accessToken,
              hasRefreshToken: !!currentCreds.refreshToken,
            },
          );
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
          this.logger.logWithContext(googleCalendarLogs.oauth2ClientCreated, {
            module: 'GoogleCalendarIntegration',
            method: 'refreshCredentials',
            userIntegrationId: this.userIntegrationId,
          });
        }

        oauth2Client.setCredentials({
          refresh_token: currentCreds.refreshToken,
        });

        if (this.logger) {
          this.logger.logWithContext(
            googleCalendarLogs.attemptingToRefreshAccessTokenWithGoogleApi,
            {
              module: 'GoogleCalendarIntegration',
              method: 'refreshCredentials',
              userIntegrationId: this.userIntegrationId,
            },
          );
        }

        try {
          const { credentials } = await oauth2Client.refreshAccessToken();

          if (this.logger) {
            this.logger.logWithContext(
              googleCalendarLogs.successfullyRefreshedAccessToken,
              {
                module: 'GoogleCalendarIntegration',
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
              googleCalendarLogs.errorDuringOAuthTokenRefresh.replace({
                error: err.message,
              }),
              err.stack || '',
              {
                module: 'GoogleCalendarIntegration',
                method: 'refreshCredentials',
                userIntegrationId: this.userIntegrationId,
                errorMessage: err.message,
                errorCode: err.code,
                errorResponse: err.response?.data,
                errorStatus: err.response?.status,
                errorStatusText: err.response?.statusText,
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
        googleCalendarLogs.updatingLocalCredentialsWithRefreshedTokens,
        {
          module: 'GoogleCalendarIntegration',
          method: 'refreshCredentials',
          userIntegrationId: this.userIntegrationId,
          hasAccessToken: !!newCredentials.accessToken,
          hasRefreshToken: !!newCredentials.refreshToken,
        },
      );
    }

    this.credentials = newCredentials;
    this.oAuth2Client.setCredentials({
      access_token: stringValue(newCredentials.accessToken),
      refresh_token: stringValue(newCredentials.refreshToken),
    });

    if (this.logger) {
      this.logger.logWithContext(googleCalendarLogs.credentialRefreshComplete, {
        module: 'GoogleCalendarIntegration',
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

  /**
   * Check if error is Google's 410 Gone - the stored sync token expired or
   * was invalidated, so the only way forward is a fresh full sync
   */
  private isSyncTokenExpiredError(thrown: unknown): boolean {
    const error = asTaskError(thrown);
    return error.code === 410 || error.response?.status === 410;
  }

  public async runTask(
    task: GoogleCalendarTask,
  ): Promise<GoogleCalendarTaskResult> {
    if (this.logger) {
      this.logger.logWithContext(
        googleCalendarLogs.runTaskReceived.replace({ taskType: task.type }),
        {
          module: 'GoogleCalendarIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
          taskType: task.type,
        },
      );
    }

    if (task.type === 'start') {
      // The cutoff is fixed once per sync and carried through every page,
      // so one run never mixes two different windows
      const timeMax = new Date(
        Date.now() + this.maxFutureDays * 24 * 60 * 60 * 1000,
      ).toISOString();
      const { syncToken, windowEnd } = this.syncState;

      // Force re-sync ignores the stored sync token and re-walks the whole
      // window via handleListEvents, which re-emits every event (it has no
      // "already have this" filter of its own, so bypassing the token here is
      // the only change calendar needs). ContentReconciliation then UPDATEs
      // each same-id row and re-embeds it.
      if (syncToken && windowEnd && !this.forceRefetch) {
        if (this.logger) {
          this.logger.logWithContext(
            googleCalendarLogs.runTaskRoutedStartIncremental,
            {
              module: 'GoogleCalendarIntegration',
              method: 'runTask',
              userIntegrationId: this.userIntegrationId,
            },
          );
        }
        // Incremental sync: only what changed since the last sync, then
        // extend the window from the stored windowEnd
        return await this.handleListChanges(
          new GoogleCalendarTask(
            'listChanges',
            new GoogleCalendarTaskPayload({
              syncToken,
              timeMin: windowEnd,
              timeMax,
              pageToken: null,
            }),
          ),
        );
      }

      if (this.logger) {
        this.logger.logWithContext(googleCalendarLogs.runTaskRoutedStartFull, {
          module: 'GoogleCalendarIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
        });
      }
      // No sync token yet (first sync, or the last one expired): walk the
      // whole calendar once
      return await this.handleListEvents(
        new GoogleCalendarTask(
          'listEvents',
          new GoogleCalendarTaskPayload({ timeMax, pageToken: null }),
        ),
      );
    } else if (task.type === 'listEvents') {
      return await this.handleListEvents(task);
    } else if (task.type === 'listChanges') {
      return await this.handleListChanges(task);
    } else if (task.type === 'extendWindow') {
      return await this.handleExtendWindow(task);
    }

    if (this.logger) {
      this.logger.warnWithContext(
        googleCalendarLogs.runTaskUnknownType.replace({ taskType: task.type }),
        {
          module: 'GoogleCalendarIntegration',
          method: 'runTask',
          userIntegrationId: this.userIntegrationId,
          taskType: task.type,
        },
      );
    }

    return new GoogleCalendarTaskResult({ output: [], tasks: [] });
  }

  /**
   * Full sync: one page of every event on the primary calendar up to
   * timeMax, with recurring events expanded into their occurrences. The last
   * page carries nextSyncToken, which is saved (with the window it covers)
   * so every later sync only fetches changes.
   */
  private async handleListEvents(
    task: GoogleCalendarTask,
  ): Promise<GoogleCalendarTaskResult> {
    const { timeMax, pageToken } = task.payload;

    if (this.logger) {
      this.logger.logWithContext(googleCalendarLogs.handleListEventsStarted, {
        module: 'GoogleCalendarIntegration',
        method: 'handleListEvents',
        userIntegrationId: this.userIntegrationId,
        pageToken,
        timeMax,
      });
    }

    // No timeMin (every past event) and no eventTypes (every event type)
    const query: calendar_v3.Params$Resource$Events$List = {
      calendarId: CALENDAR_ID,
      maxResults: MAX_RESULTS,
      singleEvents: true,
      timeMax: timeMax!,
    };
    if (pageToken) {
      query.pageToken = pageToken;
    }

    const page = await this.listEventsPage(query, 'handleListEvents');
    if (!page) {
      return new GoogleCalendarTaskResult({ output: [], tasks: [] });
    }

    const output = this.toOutputs(page, timeMax!);

    if (page.nextPageToken) {
      return new GoogleCalendarTaskResult({
        output,
        tasks: [
          new GoogleCalendarTask(
            'listEvents',
            new GoogleCalendarTaskPayload({
              timeMax,
              pageToken: page.nextPageToken,
            }),
          ),
        ],
      });
    }

    if (!page.nextSyncToken && this.logger) {
      // Without a token the next sync falls back to another full sync -
      // still correct, just not incremental
      this.logger.warnWithContext(googleCalendarLogs.noSyncTokenReturned, {
        module: 'GoogleCalendarIntegration',
        method: 'handleListEvents',
        userIntegrationId: this.userIntegrationId,
      });
    }

    return new GoogleCalendarTaskResult({
      output,
      tasks: [],
      syncState: {
        syncToken: page.nextSyncToken || null,
        windowEnd: timeMax,
      },
    });
  }

  /**
   * Incremental sync: one page of events created, changed or deleted since
   * the stored sync token. Google doesn't allow timeMax alongside a sync
   * token, so anything starting after this run's cutoff is dropped here
   * instead - extendWindow picks it up once the window reaches it. The last
   * page saves the new token and queues extendWindow.
   */
  private async handleListChanges(
    task: GoogleCalendarTask,
  ): Promise<GoogleCalendarTaskResult> {
    const { syncToken, timeMin, timeMax, pageToken } = task.payload;

    if (this.logger) {
      this.logger.logWithContext(googleCalendarLogs.handleListChangesStarted, {
        module: 'GoogleCalendarIntegration',
        method: 'handleListChanges',
        userIntegrationId: this.userIntegrationId,
        pageToken,
        timeMax,
      });
    }

    // Same singleEvents as the full sync that issued the token. No
    // showDeleted: deleted events are always included with a sync token.
    const query: calendar_v3.Params$Resource$Events$List = {
      calendarId: CALENDAR_ID,
      maxResults: MAX_RESULTS,
      singleEvents: true,
      syncToken: syncToken!,
    };
    if (pageToken) {
      query.pageToken = pageToken;
    }

    let page: calendar_v3.Schema$Events | null;
    try {
      page = await this.listEventsPage(query, 'handleListChanges', true);
    } catch (error) {
      if (!this.isSyncTokenExpiredError(error)) {
        throw error;
      }

      if (this.logger) {
        this.logger.warnWithContext(googleCalendarLogs.syncTokenExpired, {
          module: 'GoogleCalendarIntegration',
          method: 'handleListChanges',
          userIntegrationId: this.userIntegrationId,
        });
      }

      // Clear the stored state first, so if the full sync below fails
      // partway the next run starts a full sync again rather than reusing
      // the dead token
      return new GoogleCalendarTaskResult({
        output: [],
        tasks: [
          new GoogleCalendarTask(
            'listEvents',
            new GoogleCalendarTaskPayload({ timeMax, pageToken: null }),
          ),
        ],
        syncState: { syncToken: null, windowEnd: null },
      });
    }

    if (!page) {
      return new GoogleCalendarTaskResult({ output: [], tasks: [] });
    }

    const output = this.toOutputs(page, timeMax!);

    if (page.nextPageToken) {
      return new GoogleCalendarTaskResult({
        output,
        tasks: [
          new GoogleCalendarTask(
            'listChanges',
            new GoogleCalendarTaskPayload({
              syncToken,
              timeMin,
              timeMax,
              pageToken: page.nextPageToken,
            }),
          ),
        ],
      });
    }

    // A sync token only reports changes, so an occurrence (or one-off
    // event) that simply moved inside the window since the last sync never
    // shows up here - extendWindow fetches just that newly-covered slice
    const tasks: GoogleCalendarTask[] = [];
    if (timeMin && new Date(timeMin).getTime() < new Date(timeMax!).getTime()) {
      tasks.push(
        new GoogleCalendarTask(
          'extendWindow',
          new GoogleCalendarTaskPayload({ timeMin, timeMax, pageToken: null }),
        ),
      );
    }

    return new GoogleCalendarTaskResult({
      output,
      tasks,
      // Keep the old token if Google somehow omits a new one
      ...(page.nextSyncToken
        ? { syncState: { syncToken: page.nextSyncToken } }
        : {}),
    });
  }

  /**
   * One page of events starting between the previous sync's windowEnd and
   * this sync's cutoff. The last page moves windowEnd forward.
   */
  private async handleExtendWindow(
    task: GoogleCalendarTask,
  ): Promise<GoogleCalendarTaskResult> {
    const { timeMin, timeMax, pageToken } = task.payload;

    if (this.logger) {
      this.logger.logWithContext(googleCalendarLogs.handleExtendWindowStarted, {
        module: 'GoogleCalendarIntegration',
        method: 'handleExtendWindow',
        userIntegrationId: this.userIntegrationId,
        pageToken,
        timeMin,
        timeMax,
      });
    }

    const query: calendar_v3.Params$Resource$Events$List = {
      calendarId: CALENDAR_ID,
      maxResults: MAX_RESULTS,
      singleEvents: true,
      timeMin: timeMin!,
      timeMax: timeMax!,
    };
    if (pageToken) {
      query.pageToken = pageToken;
    }

    const page = await this.listEventsPage(query, 'handleExtendWindow');
    if (!page) {
      return new GoogleCalendarTaskResult({ output: [], tasks: [] });
    }

    const output = this.toOutputs(page, timeMax!);

    if (page.nextPageToken) {
      return new GoogleCalendarTaskResult({
        output,
        tasks: [
          new GoogleCalendarTask(
            'extendWindow',
            new GoogleCalendarTaskPayload({
              timeMin,
              timeMax,
              pageToken: page.nextPageToken,
            }),
          ),
        ],
      });
    }

    return new GoogleCalendarTaskResult({
      output,
      tasks: [],
      syncState: { windowEnd: timeMax },
    });
  }

  /**
   * One events.list call, with Gmail's refresh-and-retry-once on a 401.
   * Any other error is logged and yields null (the run ends, the next poll
   * cycle tries again), except a 410 when `rethrowSyncTokenExpired` is set -
   * the caller handles that by starting a full sync.
   */
  private async listEventsPage(
    query: calendar_v3.Params$Resource$Events$List,
    method: string,
    rethrowSyncTokenExpired: boolean = false,
    retryCount: number = 0,
  ): Promise<calendar_v3.Schema$Events | null> {
    try {
      const response = await this.calendarClient.events.list(query);
      const events = response.data.items || [];

      if (this.logger) {
        this.logger.logWithContext(
          googleCalendarLogs.eventsListed.replace({
            eventCount: events.length,
          }),
          {
            module: 'GoogleCalendarIntegration',
            method,
            userIntegrationId: this.userIntegrationId,
            eventCount: events.length,
            hasNextPageToken: !!response.data.nextPageToken,
            hasNextSyncToken: !!response.data.nextSyncToken,
          },
        );
      }

      return response.data;
    } catch (error) {
      const err = asTaskError(error);
      // If it's a 401 error and we haven't retried yet, refresh credentials and retry
      if (this.isAuthError(error) && retryCount === 0) {
        if (this.logger) {
          this.logger.logWithContext(
            googleCalendarLogs.authErrorDetectedWhileListingEventsRetrying,
            {
              module: 'GoogleCalendarIntegration',
              method,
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
        return await this.listEventsPage(
          query,
          method,
          rethrowSyncTokenExpired,
          retryCount + 1,
        );
      }

      if (rethrowSyncTokenExpired && this.isSyncTokenExpiredError(error)) {
        throw error;
      }

      if (this.logger) {
        this.logger.errorWithContext(
          googleCalendarLogs.errorFetchingEventList.replace({
            error: err.message,
          }),
          err.stack || '',
          {
            module: 'GoogleCalendarIntegration',
            method,
            userIntegrationId: this.userIntegrationId,
            errorMessage: err.message,
            errorCode: err.code,
            retryCount,
          },
        );
      }
      return null;
    }
  }

  /**
   * Map one page of events into outputs. Skips events with no id and
   * anything starting at or after the cutoff - Google's own timeMax is
   * exclusive on start time, and incremental sync can't send it at all.
   * A cancelled event emits a `deleted: true` output instead of being
   * skipped, so the orchestrator soft-deletes whatever was previously
   * saved for it.
   */
  private toOutputs(
    page: calendar_v3.Schema$Events,
    timeMax: string,
  ): GoogleCalendarTaskOutput[] {
    const output: GoogleCalendarTaskOutput[] = [];
    const calendarTimeZone = page.timeZone || null;
    const cutoff = new Date(timeMax).getTime();
    let skippedBeyondCutoff = 0;

    for (const event of page.items || []) {
      if (!event.id) {
        if (this.logger) {
          this.logger.warnWithContext(
            googleCalendarLogs.eventSkippedMissingId,
            {
              module: 'GoogleCalendarIntegration',
              method: 'toOutputs',
              userIntegrationId: this.userIntegrationId,
            },
          );
        }
        continue;
      }

      // A cancelled event may only carry an id (no summary/start/end) -
      // there's nothing to save, but the id tells the orchestrator what to
      // soft-delete.
      if (event.status === 'cancelled') {
        output.push(
          new GoogleCalendarTaskOutput({
            code: 200,
            id: `${CALENDAR_ID}:${event.id}`,
            deleted: true,
          }),
        );
        continue;
      }

      const start = this.getEventStart(event);
      if (start && start.getTime() >= cutoff) {
        skippedBeyondCutoff++;
        continue;
      }

      const content = this.toContent({ event, calendarTimeZone });

      output.push(
        new GoogleCalendarTaskOutput({
          code: 200,
          id: `${CALENDAR_ID}:${event.id}`,
          timestamp: event.updated ? new Date(event.updated) : null,
          content,
          searchableText: this.toSearchableText(content),
        }),
      );
    }

    if (skippedBeyondCutoff > 0 && this.logger) {
      this.logger.logWithContext(
        googleCalendarLogs.eventsSkippedBeyondCutoff.replace({
          eventCount: skippedBeyondCutoff,
        }),
        {
          module: 'GoogleCalendarIntegration',
          method: 'toOutputs',
          userIntegrationId: this.userIntegrationId,
          eventCount: skippedBeyondCutoff,
          timeMax,
        },
      );
    }

    return output;
  }

  // Start as a Date - dateTime for timed events, midnight UTC of `date` for
  // all-day ones. null when the event has no usable start.
  private getEventStart(event: calendar_v3.Schema$Event): Date | null {
    if (event.start?.dateTime) {
      const start = new Date(event.start.dateTime);
      return isNaN(start.getTime()) ? null : start;
    }
    if (event.start?.date) {
      return this.parseDateOnly(event.start.date);
    }
    return null;
  }

  // Positive whole number of days from config, else the manifest default,
  // else DEFAULT_MAX_FUTURE_DAYS
  private parseMaxFutureDays(value: unknown): number {
    for (const candidate of [
      value,
      this.manifest?.config?.maxFutureDays?.default,
    ]) {
      const parsed = Number(candidate);
      if (
        candidate !== undefined &&
        candidate !== null &&
        candidate !== '' &&
        Number.isInteger(parsed) &&
        parsed > 0
      ) {
        return parsed;
      }
    }
    return DEFAULT_MAX_FUTURE_DAYS;
  }

  public async shutdown(): Promise<void> {
    if (this.oAuth2Client) {
      this.oAuth2Client.setCredentials({});
    }
  }

  /**
   * Map a Google Calendar event into the consistent BaseContent shape.
   * `body` leads with a human-readable date line so searches like
   * "dentist March" or "Tuesday standup" match - start/end are also kept in
   * metadata for display. A recurring event arrives as one event per
   * occurrence (singleEvents=true), each with its own date line and
   * recurringEventId.
   */
  public toContent(raw: GoogleCalendarRawEvent): BaseContent {
    const { event, calendarTimeZone } = raw;

    const body = [
      this.formatDateLine(event, calendarTimeZone),
      event.location ? `Location: ${event.location}` : '',
      this.stripHtml(event.description || ''),
    ]
      .filter(Boolean)
      .join('\n')
      .substring(0, MAX_TEXT_LENGTH);

    const conferenceEntryPoints = event.conferenceData?.entryPoints || [];
    const conferenceEntryPoint =
      conferenceEntryPoints.find((e) => e.entryPointType === 'video') ||
      conferenceEntryPoints[0];

    // Attendees who are also the organizer aren't double-counted as both
    // roles - organizer wins, since that's the more specific role. Emails
    // are lowercased for the same case-insensitive matching reason as
    // Gmail's identities (see BaseContent.identities). Each person also
    // contributes a SECOND identity entry (same role, lowercased
    // displayName) when the Calendar API gives us one - not a separate
    // `name` field on Identity, since the search-side `should` clause only
    // ever term-matches the single `value` field (see search.service.ts).
    const identities: Identity[] = [
      ...(event.organizer?.email
        ? [
            {
              value: event.organizer.email.toLowerCase(),
              role: 'organizer' as const,
            },
            ...(event.organizer.displayName
              ? [
                  {
                    value: event.organizer.displayName.toLowerCase(),
                    role: 'organizer' as const,
                  },
                ]
              : []),
          ]
        : []),
      ...(event.attendees || [])
        .filter((attendee) => attendee.email && !attendee.organizer)
        .flatMap((attendee) => [
          {
            value: attendee.email!.toLowerCase(),
            role: 'participant' as const,
          },
          ...(attendee.displayName
            ? [
                {
                  value: attendee.displayName.toLowerCase(),
                  role: 'participant' as const,
                },
              ]
            : []),
        ]),
    ];

    return {
      title: event.summary || '(No title)',
      body,
      source: event.htmlLink || '',
      identities,
      metadata: {
        calendarId: CALENDAR_ID,
        eventId: event.id || null,
        iCalUID: event.iCalUID || null,
        status: event.status || null,
        visibility: event.visibility || null,
        start: event.start || null,
        end: event.end || null,
        allDay: !!event.start?.date && !event.start?.dateTime,
        organizer: event.organizer
          ? {
              email: event.organizer.email || null,
              displayName: event.organizer.displayName || null,
            }
          : null,
        creator: event.creator
          ? {
              email: event.creator.email || null,
              displayName: event.creator.displayName || null,
            }
          : null,
        attendees: (event.attendees || []).map((attendee) => ({
          email: attendee.email || null,
          displayName: attendee.displayName || null,
          responseStatus: attendee.responseStatus || null,
          optional: !!attendee.optional,
          organizer: !!attendee.organizer,
        })),
        recurringEventId: event.recurringEventId || null,
        originalStartTime: event.originalStartTime || null,
        conferenceUri: conferenceEntryPoint?.uri || null,
        eventType: event.eventType || null,
        created: event.created || null,
      },
    };
  }

  /**
   * Searchable text = title/body (base default, which already includes the
   * date line and location) plus organizer and attendee names/emails, so
   * events stay searchable by who was in them even though those live in
   * metadata, not body.
   */
  public toSearchableText(content: BaseContent): string {
    // This integration's own metadata, as toContent() builds it
    const { organizer, attendees } = (content.metadata || {}) as {
      organizer?: GoogleCalendarPerson | null;
      attendees?: GoogleCalendarPerson[];
    };
    const people = [
      organizer?.displayName,
      organizer?.email,
      ...(attendees || []).flatMap((attendee) => [
        attendee.displayName,
        attendee.email,
      ]),
    ];
    return [super.toSearchableText(content), ...people]
      .filter(Boolean)
      .join(' ')
      .trim()
      .substring(0, MAX_TEXT_LENGTH);
  }

  /**
   * Human-readable date line, e.g.
   * "Tuesday, March 3, 2026, 2:00 PM to 3:00 PM (America/Los_Angeles)" or
   * "Tuesday, March 3, 2026 (all day)". Empty string if the event has no
   * usable start.
   */
  public formatDateLine(
    event: calendar_v3.Schema$Event,
    calendarTimeZone: string | null,
  ): string {
    const start = event.start;
    const end = event.end;

    if (start?.date) {
      const startDate = this.parseDateOnly(start.date);
      if (!startDate) {
        return '';
      }
      // end.date is exclusive - an all-day event on March 3 ends on March 4
      const endDate = end?.date ? this.parseDateOnly(end.date) : null;
      const lastDate = endDate
        ? new Date(endDate.getTime() - 24 * 60 * 60 * 1000)
        : startDate;

      const startText = this.formatDate(startDate, 'UTC');
      const lastText = this.formatDate(lastDate, 'UTC');
      if (lastDate.getTime() <= startDate.getTime() || lastText === startText) {
        return `${startText} (all day)`;
      }
      return `${startText} to ${lastText} (all day)`;
    }

    if (!start?.dateTime) {
      return '';
    }

    const startDate = new Date(start.dateTime);
    if (isNaN(startDate.getTime())) {
      return '';
    }

    const timeZone = this.resolveTimeZone(
      start.timeZone || calendarTimeZone || 'UTC',
    );
    const startDay = this.formatDate(startDate, timeZone);
    const startTime = this.formatTime(startDate, timeZone);

    const endDate = end?.dateTime ? new Date(end.dateTime) : null;
    if (!endDate || isNaN(endDate.getTime())) {
      return `${startDay}, ${startTime} (${timeZone})`;
    }

    const endDay = this.formatDate(endDate, timeZone);
    const endTime = this.formatTime(endDate, timeZone);
    if (endDay === startDay) {
      return `${startDay}, ${startTime} to ${endTime} (${timeZone})`;
    }
    return `${startDay}, ${startTime} to ${endDay}, ${endTime} (${timeZone})`;
  }

  // "YYYY-MM-DD" as midnight UTC, so formatting in UTC gives back the same
  // calendar day regardless of the server's own time zone
  private parseDateOnly(value: string): Date | null {
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) {
      return null;
    }
    const date = new Date(
      Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
    );
    return isNaN(date.getTime()) ? null : date;
  }

  // Falls back to UTC for a time zone the runtime's ICU doesn't know
  private resolveTimeZone(timeZone: string): string {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone });
      return timeZone;
    } catch {
      return 'UTC';
    }
  }

  private formatDate(date: Date, timeZone: string): string {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  }

  private formatTime(date: Date, timeZone: string): string {
    // Newer ICU versions put a narrow no-break space before AM/PM - normalize
    // to a plain space so "2:00 PM" matches what people type
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
    })
      .format(date)
      .replace(/[  ]/g, ' ');
  }

  private stripHtml(value: string): string {
    return (value || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/&amp;/gi, '&')
      .replace(/\s+/g, ' ')
      .trim();
  }
}

// register
export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: GoogleCalendarIntegration,
  };
};
