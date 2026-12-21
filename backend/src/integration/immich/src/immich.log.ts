import { createLogs } from '../../../common/logger/create-logs.helper';

export const immichLogs = createLogs('immichLogs', {
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
  taskReceived: 'Task received: $TASK_TYPE',
  taskTypeUnknown: 'Unknown task type: $TASK_TYPE',
  libraryListed:
    'Immich has $CAPTIONED_COUNT photos and videos with captions, $DELETED_COUNT captions removed',
});
