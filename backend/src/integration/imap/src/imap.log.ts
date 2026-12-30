import { createLogs } from '../../../common/logger/create-logs.helper';

export const imapLogs = createLogs('imapLogs', {
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
  taskReceived: 'Task received: $TASK_TYPE',
  taskTypeUnknown: 'Unknown task type: $TASK_TYPE',
  foldersListed: 'The mailbox has $FOLDER_COUNT folders to index',
  folderCompared:
    'Folder $FOLDER has $MESSAGE_COUNT messages: $NEW_COUNT to read, $DELETED_COUNT removed',
  messageUnreadable: 'Message $UID in folder $FOLDER could not be read: $ERROR',
});
