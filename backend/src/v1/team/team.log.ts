import { createLogs } from '../../common/logger/create-logs.helper';

export const teamLogs = createLogs('teamLogs', {
  createOneComplete: 'Team $ID created',
  readManyComplete: 'Team list retrieval completed with total: $TOTAL',
  notFoundError: 'Team not found for id: $ID',
  updateOneComplete: 'Team $ID updated',
  deleteOneComplete: 'Team $ID deleted',
});
