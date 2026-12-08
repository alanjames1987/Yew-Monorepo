import { createLogs } from '../../common/logger/create-logs.helper';

export const grantLogs = createLogs('grantLogs', {
  createOneComplete: 'Grant $ID created for $PERMISSION',
  updateManyComplete:
    'Grants for user $USER_ID replaced: $ADDED added, $REMOVED removed',
  readMeComplete: 'Own grant list retrieval completed with total: $TOTAL',
});
