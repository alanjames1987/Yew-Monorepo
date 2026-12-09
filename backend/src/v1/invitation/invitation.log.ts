import { createLogs } from '../../common/logger/create-logs.helper';

export const invitationLogs = createLogs('invitationLogs', {
  createOneComplete: 'Invitation $ID created for organization $ORGANIZATION_ID',
  readManyComplete: 'Invitation list retrieval completed with total: $TOTAL',
  notFoundError: 'Invitation not found for id: $ID',
  deleteOneComplete: 'Invitation $ID revoked',
  acceptOneComplete: 'Invitation $ID accepted by user $USER_ID',
});
