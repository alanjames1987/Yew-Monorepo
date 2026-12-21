import { createLogs } from '../../../common/logger/create-logs.helper';

export const outlookLogs = createLogs('outlookLogs', {
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
  taskReceived: 'Task received: $TASK_TYPE',
  taskTypeUnknown: 'Unknown task type: $TASK_TYPE',
  foldersListed: 'Outlook has $FOLDER_COUNT folders to index',
  deltaExpired:
    'Outlook no longer knows what changed in folder $FOLDER, so it is listed again',
});
