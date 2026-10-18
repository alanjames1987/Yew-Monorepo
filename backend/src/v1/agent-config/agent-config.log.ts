import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * Agent Config Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const agentConfigLogs = createLogs('agentConfigLogs', {
  // createOne / updateOne
  createOneStarting:
    'Agent config creation initiated for userId: $USER_ID and provider: $PROVIDER',
  createOneComplete:
    'Agent config $ID created for userId: $USER_ID and provider: $PROVIDER',
  validationFailed:
    'Agent config validation failed for provider: $PROVIDER with error: $ERROR',
  updateOneComplete: 'Agent config $ID updated for userId: $USER_ID',

  // readMany / readOne
  readManyStarting:
    'Agent config list retrieval initiated for userId: $USER_ID',
  readManyComplete: 'Agent config list retrieval completed with total: $TOTAL',
  readOneNotFoundError: 'Agent config not found for id: $ID',

  // deleteOne
  deleteOneComplete: 'Agent config $ID deleted for userId: $USER_ID',
});
