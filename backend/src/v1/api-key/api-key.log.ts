import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * API Key Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const apiKeyLogs = createLogs('apiKeyLogs', {
  createOneStarting: 'API key creation initiated for userId: $USER_ID',
  createOneComplete: 'API key $ID created for userId: $USER_ID',
  readManyStarting: 'API key list retrieval initiated for userId: $USER_ID',
  readManyComplete: 'API key list retrieval completed with total: $TOTAL',
  readOneNotFoundError: 'API key not found for id: $ID',
  updateOneComplete: 'API key $ID updated for userId: $USER_ID',
  deleteOneComplete: 'API key $ID soft-deleted for userId: $USER_ID',
});
