import { createLogs } from '../../common/logger/create-logs.helper';

export const chatLogs = createLogs('chatLogs', {
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
  taskReceived: 'Task received: $TASK_TYPE',
  taskTypeUnknown: 'Unknown task type: $TASK_TYPE',
  channelRead:
    'Read channel $CHANNEL_ID: $THREAD_COUNT threads saved, $PENDING_COUNT to read, $DELETED_COUNT removed',
});
