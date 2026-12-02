import { createLogs } from '../../common/logger/create-logs.helper';

export const organizationLogs = createLogs('organizationLogs', {
  createOneComplete: 'Organization $ID created',
  readManyComplete: 'Organization list retrieval completed with total: $TOTAL',
  notFoundError: 'Organization not found for id: $ID',
  updateOneComplete: 'Organization $ID updated',
  deleteOneComplete: 'Organization $ID deleted',
  defaultCreated: 'Default organization $ID created',
});
