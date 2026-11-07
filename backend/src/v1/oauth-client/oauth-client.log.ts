import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * OAuth Client Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const oauthClientLogs = createLogs('oauthClientLogs', {
  registerOneStarting: 'OAuth client registration initiated: $CLIENT_NAME',
  registerOneComplete: 'OAuth client $ID registered: $CLIENT_NAME',

  readManyStarting: 'OAuth client list retrieval initiated',
  readManyComplete: 'OAuth client list retrieval completed with total: $TOTAL',
  readOneNotFoundError: 'OAuth client not found for id: $ID',
  readOneByClientIdNotFoundError:
    'OAuth client not found for clientId: $CLIENT_ID',

  deleteOneComplete:
    'OAuth client $ID deleted, cascading to its consents and tokens',
});
