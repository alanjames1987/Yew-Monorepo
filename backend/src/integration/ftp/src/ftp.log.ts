import { createLogs } from '../../../common/logger/create-logs.helper';

export const ftpLogs = createLogs('ftpLogs', {
  connectedToServer: 'Connected to FTP server',
  failedToConnectToServer: 'Failed to connect to FTP server with error: $ERROR',
  authenticationValidated: 'Authentication validated',
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
  connectionClosed: 'Connection closed',
  runTaskReceived: 'Run task received: $TASK_TYPE',
  runTaskRoutedStart: 'Run task routed to start',
  runTaskRoutedListDirectory: 'Run task routed to listDirectory',
  runTaskRoutedDownloadFile: 'Run task routed to downloadFile',
  runTaskUnknownType: 'Run task received unknown type: $TASK_TYPE',
  handleListDirectoryStarted:
    'List directory started for $PATH at depth $DEPTH',
  handleDownloadFileStarted: 'Download file started for $FULL_PATH',
  errorClosingConnection: 'Error closing connection with error: $ERROR',
  itemsListed: 'Listed $ITEM_COUNT items in $CURRENT_PATH',
  readableFilesFiltered:
    'Filtered to $READABLE_FILE_COUNT readable files from $TOTAL_FILE_COUNT total files',
  handleListDirectoryDepthExceeded:
    'List directory skipped because depth $DEPTH exceeds max depth $MAX_DEPTH',
  oversizedFilesSkipped:
    'Skipped $SKIPPED_COUNT oversized files in $CURRENT_PATH',
  downloadTasksEnqueued:
    'Enqueued $TASK_COUNT download tasks for $CURRENT_PATH',
  handleListDirectoryComplete:
    'List directory complete for $CURRENT_PATH with $OUTPUT_COUNT outputs and $TASK_COUNT tasks',
  existingFilesSummary:
    '$EXISTING_COUNT files already exist, $NEW_COUNT are new',
  deletedFilesDetected:
    'Detected $DELETED_COUNT previously-known files no longer present in $CURRENT_PATH',
  subdirectoryTasksCreated:
    'Created $SUBDIRECTORY_COUNT subdirectory tasks (recursive mode)',
  errorListingDirectory: 'Error listing directory with error: $ERROR',
  pathAndFilenameRequiredForDownloadFile:
    'Path and filename required for downloadFile',
  listReportedSize:
    'LIST-reported size for $FULL_PATH: $REPORTED_SIZE (rawModifiedAt: $RAW_MODIFIED_AT)',
  downloadedFile: 'Downloaded file $FULL_PATH',
  fileTextNotRead: 'Saved $FULL_PATH without its text: $REASON',
  fileTextTruncated:
    'Saved only the beginning of $FULL_PATH because its text is too long',
  errorDownloadingFile: 'Error downloading file with error: $ERROR',
});
