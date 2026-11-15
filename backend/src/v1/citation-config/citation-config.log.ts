import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * Citation Config Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const citationConfigLogs = createLogs('citationConfigLogs', {
  // createOne / updateOne
  createOneStarting:
    'Citation config creation initiated for userId: $USER_ID and provider: $PROVIDER',
  createOneComplete:
    'Citation config $ID created for userId: $USER_ID and provider: $PROVIDER',
  validationFailed:
    'Citation config validation failed for provider: $PROVIDER with error: $ERROR',
  updateOneComplete: 'Citation config $ID updated for userId: $USER_ID',

  // readMany / readOne
  readManyStarting:
    'Citation config list retrieval initiated for userId: $USER_ID',
  readManyComplete:
    'Citation config list retrieval completed with total: $TOTAL',
  readOneNotFoundError: 'Citation config not found for id: $ID',

  // deleteOne
  deleteOneComplete: 'Citation config $ID deleted for userId: $USER_ID',
});
