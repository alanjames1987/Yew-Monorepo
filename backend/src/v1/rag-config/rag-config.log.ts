import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * RAG Config Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const ragConfigLogs = createLogs('ragConfigLogs', {
  // createOne / updateOne
  createOneStarting:
    'RAG config creation initiated for userId: $USER_ID and provider: $PROVIDER',
  createOneComplete:
    'RAG config $ID created for userId: $USER_ID and provider: $PROVIDER',
  validationFailed:
    'RAG config validation failed for provider: $PROVIDER with error: $ERROR',
  updateOneComplete: 'RAG config $ID updated for userId: $USER_ID',

  // readMany / readOne
  readManyStarting: 'RAG config list retrieval initiated for userId: $USER_ID',
  readManyComplete: 'RAG config list retrieval completed with total: $TOTAL',
  readOneNotFoundError: 'RAG config not found for id: $ID',

  // deleteOne
  deleteOneComplete: 'RAG config $ID deleted for userId: $USER_ID',
});
