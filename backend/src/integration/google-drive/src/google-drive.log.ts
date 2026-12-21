import { createLogs } from '../../../common/logger/create-logs.helper';

export const googleDriveLogs = createLogs('googleDriveLogs', {
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
  taskReceived: 'Task received: $TASK_TYPE',
  taskTypeUnknown: 'Unknown task type: $TASK_TYPE',
  filesListed:
    'Listed a page of $FILE_COUNT files in $DRIVE, $DOWNLOAD_COUNT to download',
  changesListed:
    'Listed a page of $CHANGE_COUNT changes in $DRIVE, $DOWNLOAD_COUNT to download, $DELETED_COUNT removed',
  changesExpired: 'Changes for $DRIVE expired, so every file is listed again',
  missingFilesRemoved: 'Removed $DELETED_COUNT files no longer in $DRIVE',
  removalSkipped:
    'Google returned an incomplete list for $DRIVE, so nothing was removed',
  fileTextNotRead: 'Saved file $FILE_ID without its text: $REASON',
});
