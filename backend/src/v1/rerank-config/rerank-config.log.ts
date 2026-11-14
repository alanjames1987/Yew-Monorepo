import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * Rerank Config Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const rerankConfigLogs = createLogs('rerankConfigLogs', {
  // createOne / updateOne
  createOneStarting:
    'Rerank config creation initiated for userId: $USER_ID and provider: $PROVIDER',
  createOneComplete:
    'Rerank config $ID created for userId: $USER_ID and provider: $PROVIDER',
  validationFailed:
    'Rerank config validation failed for provider: $PROVIDER with error: $ERROR',
  updateOneComplete: 'Rerank config $ID updated for userId: $USER_ID',

  // readMany / readOne
  readManyStarting:
    'Rerank config list retrieval initiated for userId: $USER_ID',
  readManyComplete: 'Rerank config list retrieval completed with total: $TOTAL',
  readOneNotFoundError: 'Rerank config not found for id: $ID',

  // deleteOne
  deleteOneComplete: 'Rerank config $ID deleted for userId: $USER_ID',
});
