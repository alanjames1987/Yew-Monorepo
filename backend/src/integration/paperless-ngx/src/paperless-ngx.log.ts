import { createLogs } from '../../../common/logger/create-logs.helper';

export const paperlessLogs = createLogs('paperlessLogs', {
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
  taskReceived: 'Task received: $TASK_TYPE',
  taskTypeUnknown: 'Unknown task type: $TASK_TYPE',
  documentsCompared:
    'Paperless-ngx has $DOCUMENT_COUNT documents: $CHANGED_COUNT to read, $DELETED_COUNT removed',
});
