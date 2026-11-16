import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * Integration Config Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const integrationConfigLogs = createLogs('integrationConfigLogs', {
  // createOne / updateOne
  createOneStarting:
    'Integration config creation initiated for userId: $USER_ID and integrationDomain: $INTEGRATION_DOMAIN',
  createOneComplete:
    'Integration config $ID created for userId: $USER_ID and integrationDomain: $INTEGRATION_DOMAIN',
  createOneAlreadyExists:
    'Integration config already exists for userId: $USER_ID and integrationDomain: $INTEGRATION_DOMAIN',
  updateOneComplete: 'Integration config $ID updated for userId: $USER_ID',

  // readMany / readOne
  readManyStarting:
    'Integration config list retrieval initiated for userId: $USER_ID',
  readManyComplete:
    'Integration config list retrieval completed with total: $TOTAL',
  readOneNotFoundError: 'Integration config not found for id: $ID',

  // deleteOne
  deleteOneComplete: 'Integration config $ID deleted for userId: $USER_ID',
});
