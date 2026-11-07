import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * OAuth Consent Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const oauthConsentLogs = createLogs('oauthConsentLogs', {
  createOneStarting:
    'OAuth consent creation initiated for userId: $USER_ID and oauthClientId: $OAUTH_CLIENT_ID',
  createOneComplete:
    'OAuth consent $ID created for userId: $USER_ID and oauthClientId: $OAUTH_CLIENT_ID',

  readManyStarting:
    'OAuth consent list retrieval initiated for userId: $USER_ID',
  readManyComplete: 'OAuth consent list retrieval completed with total: $TOTAL',
  readOneNotFoundError: 'OAuth consent not found for id: $ID',

  deleteOneComplete:
    'OAuth consent $ID revoked for userId: $USER_ID, cascading to its access and refresh tokens',
});
