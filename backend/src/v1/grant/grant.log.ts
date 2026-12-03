import { createLogs } from '../../common/logger/create-logs.helper';

export const grantLogs = createLogs('grantLogs', {
  readMeComplete: 'Own grant list retrieval completed with total: $TOTAL',
});
