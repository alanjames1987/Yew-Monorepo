import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * OAuth Refresh Token Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const oauthRefreshTokenLogs = createLogs('oauthRefreshTokenLogs', {
  issueOneComplete:
    'OAuth refresh token $ID issued for userId: $USER_ID and oauthClientId: $OAUTH_CLIENT_ID',

  readManyStarting:
    'OAuth refresh token list retrieval initiated for userId: $USER_ID',
  readManyComplete:
    'OAuth refresh token list retrieval completed with total: $TOTAL',
  readOneNotFoundError: 'OAuth refresh token not found for id: $ID',

  revokeOneComplete: 'OAuth refresh token $ID revoked',
  rotateOneInvalidError:
    'OAuth refresh token rotation rejected - token invalid, expired, or already used',
});
