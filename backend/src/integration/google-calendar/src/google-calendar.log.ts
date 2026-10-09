import { createLogs } from '../../../common/logger/create-logs.helper';

export const googleCalendarLogs = createLogs('googleCalendarLogs', {
  constructorCalled: 'Constructor called',
  initializeCalled: 'Initialize called',
  noAccessTokenFoundDuringInitialization:
    'No access token found during initialization',
  settingCredentialsOnOAuth2Client: 'Setting credentials on OAuth2 client',
  runTaskReceived: 'Run task received: $TASK_TYPE',
  runTaskRoutedStartFull:
    'Start task routed to a full sync (no stored sync token)',
  runTaskRoutedStartIncremental:
    'Start task routed to an incremental sync from the stored sync token',
  runTaskUnknownType: 'Run task received unknown type: $TASK_TYPE',
  authenticationValidationSucceeded: 'Authentication validation succeeded',
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
  startingCredentialRefresh: 'Starting credential refresh',
  currentCredentialsStructure: 'Current credentials structure',
  oauth2ClientCreated: 'OAuth2 client created',
  attemptingToRefreshAccessTokenWithGoogleApi:
    'Attempting to refresh access token with Google API',
  successfullyRefreshedAccessToken: 'Successfully refreshed access token',
  errorDuringOAuthTokenRefresh:
    'Error during OAuth token refresh with error: $ERROR',
  updatingLocalCredentialsWithRefreshedTokens:
    'Updating local credentials with refreshed tokens',
  credentialRefreshComplete: 'Credential refresh complete',
  handleListEventsStarted: 'Handle listEvents started',
  handleListChangesStarted: 'Handle listChanges started',
  handleExtendWindowStarted: 'Handle extendWindow started',
  eventsListed: 'Listed $EVENT_COUNT Google Calendar events',
  eventSkippedMissingId: 'Skipped Google Calendar event with no id',
  eventsSkippedBeyondCutoff:
    'Skipped $EVENT_COUNT Google Calendar events starting after the cutoff',
  noSyncTokenReturned:
    'Full sync finished without a nextSyncToken, the next sync will be a full sync again',
  syncTokenExpired:
    'Stored sync token expired (410), clearing sync state and starting a full sync',
  authErrorDetectedWhileListingEventsRetrying:
    'Auth error detected while listing events, refreshing credentials and retrying',
  errorFetchingEventList: 'Error fetching event list with error: $ERROR',
});
