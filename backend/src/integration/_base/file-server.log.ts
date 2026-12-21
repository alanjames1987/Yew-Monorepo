import { createLogs } from '../../common/logger/create-logs.helper';

export const fileServerLogs = createLogs('fileServerLogs', {
  taskReceived: 'Task received: $TASK_TYPE',
  taskTypeUnknown: 'Unknown task type: $TASK_TYPE',
  taskPayloadIncomplete: 'Task $TASK_TYPE is missing its path or filename',
  directoryTooDeep:
    'Skipped $PATH because depth $DEPTH is over the limit of $MAX_DEPTH',
  directoryListed:
    'Listed $PATH: $ITEM_COUNT items, $READABLE_COUNT readable files, $EXISTING_COUNT already saved, $OVERSIZED_COUNT too large, $DELETED_COUNT removed, $TASK_COUNT tasks queued',
  directoryListFailed: 'Failed to list $PATH with error: $ERROR',
  fileDownloaded: 'Downloaded $PATH',
  fileDownloadFailed: 'Failed to download $PATH with error: $ERROR',
  fileTextNotRead: 'Saved $PATH without its text: $REASON',
  fileTextTruncated:
    'Saved only the beginning of $PATH because its text is too long',
});
