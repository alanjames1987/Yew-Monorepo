import { createLogs } from '../../../common/logger/create-logs.helper';

export const confluenceLogs = createLogs('confluenceLogs', {
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
  taskReceived: 'Task received: $TASK_TYPE',
  taskTypeUnknown: 'Unknown task type: $TASK_TYPE',
  pagesListed:
    'Listed $COUNT $KIND in space $SPACE_ID: $CHANGED_COUNT new or changed',
  missingRemoved: 'Removed $COUNT $KIND no longer in space $SPACE_ID',
});
