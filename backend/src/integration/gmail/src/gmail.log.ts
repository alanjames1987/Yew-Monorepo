import { createLogs } from '../../../common/logger/create-logs.helper';

export const gmailLogs = createLogs('gmailLogs', {
  constructorCalled: 'Constructor called',
  initializeCalled: 'Initialize called',
  noAccessTokenFoundDuringInitialization:
    'No access token found during initialization',
  settingCredentialsOnOAuth2Client: 'Setting credentials on OAuth2 client',
  runTaskReceived: 'Run task received: $TASK_TYPE',
  runTaskRoutedStartFull: 'Run task routed to start (full sync)',
  runTaskRoutedStartIncremental:
    'Run task routed to start (incremental, via checkChanges)',
  runTaskRoutedGetEmailList: 'Run task routed to getEmailList',
  runTaskRoutedCheckChanges: 'Run task routed to checkChanges',
  runTaskRoutedDownloadEmail: 'Run task routed to downloadEmail',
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
  stoppingPaginationAfterConsecutivePagesWithNoNewEmails:
    'Stopping pagination after $MAX_EMPTY_PAGES consecutive pages with no new emails',
  handleGetEmailListStarted: 'Handle getEmailList started',
  messagesListed: 'Listed $MESSAGE_COUNT Gmail messages',
  downloadTasksEnqueued: 'Enqueued $TASK_COUNT downloadEmail tasks',
  nextPageTaskEnqueued:
    'Enqueued next getEmailList task for page token $PAGE_TOKEN',
  handleGetEmailListComplete:
    'Handle getEmailList complete with $OUTPUT_COUNT outputs and $TASK_COUNT tasks',
  handleDownloadEmailStarted: 'Handle downloadEmail started for $EMAIL_ID',
  downloadEmailSucceeded: 'Downloaded email $EMAIL_ID',
  handleDownloadEmailComplete:
    'Handle downloadEmail complete for $EMAIL_ID with $OUTPUT_COUNT outputs and $TASK_COUNT tasks',
  authErrorDetectedInHandleGetEmailListRetrying:
    'Auth error detected in handleGetEmailList, refreshing credentials and retrying',
  errorFetchingEmailList: 'Error fetching email list with error: $ERROR',
  authErrorDetectedWhileDownloadingEmailRetrying:
    'Auth error detected while downloading email, refreshing credentials and retrying',
  errorDownloadingEmail: 'Error downloading email with error: $ERROR',
  errorDecodingBase64Body: 'Error decoding base64 body with error: $ERROR',
  historyIdCaptured: 'Captured Gmail historyId $HISTORY_ID after full sync',
  errorCapturingHistoryId: 'Error capturing Gmail historyId with error: $ERROR',
  handleCheckChangesStarted: 'Handle checkChanges started',
  historyRecordsListed: 'Listed $RECORD_COUNT Gmail history records',
  handleCheckChangesComplete:
    'Handle checkChanges complete with $OUTPUT_COUNT outputs and $TASK_COUNT tasks',
  authErrorDetectedInHandleCheckChangesRetrying:
    'Auth error detected in handleCheckChanges, refreshing credentials and retrying',
  historyIdExpired: 'Gmail historyId expired, falling back to a full resync',
  errorFetchingHistory: 'Error fetching Gmail history with error: $ERROR',
});
