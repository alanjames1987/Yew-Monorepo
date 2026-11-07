import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * OAuth Access Token Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const oauthAccessTokenLogs = createLogs('oauthAccessTokenLogs', {
  issueOneComplete:
    'OAuth access token $ID issued for userId: $USER_ID and oauthClientId: $OAUTH_CLIENT_ID',

  readManyStarting:
    'OAuth access token list retrieval initiated for userId: $USER_ID',
  readManyComplete:
    'OAuth access token list retrieval completed with total: $TOTAL',
  readOneNotFoundError: 'OAuth access token not found for id: $ID',

  revokeOneComplete: 'OAuth access token $ID revoked',
});
