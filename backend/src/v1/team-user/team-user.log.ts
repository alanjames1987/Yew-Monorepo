import { createLogs } from '../../common/logger/create-logs.helper';

export const teamUserLogs = createLogs('teamUserLogs', {
  createOneComplete: 'Team member $ID created',
  readManyComplete: 'Team member list retrieval completed with total: $TOTAL',
  notFoundError: 'Team member not found for id: $ID',
  deleteOneComplete: 'Team member $ID deleted',
});
