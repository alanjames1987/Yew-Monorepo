import { createLogs } from '../../common/logger/create-logs.helper';

export const organizationLogs = createLogs('organizationLogs', {
  createOneComplete: 'Organization $ID created',
  readManyComplete: 'Organization list retrieval completed with total: $TOTAL',
  notFoundError: 'Organization not found for id: $ID',
  updateOneComplete: 'Organization $ID updated',
  transferOneComplete: 'Organization $ID transferred to $USER_ID',
  setOwnerComplete:
    'Organization $ID owner set to $USER_ID from the command line',
  defaultCreated: 'Default organization $ID created',
  createBootstrapComplete: 'First organization $ID created',
  readBootstrapStatusComplete:
    'Organization bootstrap status read with existing organization count: $COUNT',
});
