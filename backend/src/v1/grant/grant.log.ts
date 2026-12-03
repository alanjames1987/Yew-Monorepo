import { createLogs } from '../../common/logger/create-logs.helper';

export const grantLogs = createLogs('grantLogs', {
  createOneComplete: 'Grant $ID created for $PERMISSION',
  readMeComplete: 'Own grant list retrieval completed with total: $TOTAL',
});
