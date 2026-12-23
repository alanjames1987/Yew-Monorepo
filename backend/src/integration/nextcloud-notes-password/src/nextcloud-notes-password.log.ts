import { createLogs } from '../../../common/logger/create-logs.helper';

export const nextcloudNotesPasswordLogs = createLogs(
  'nextcloudNotesPasswordLogs',
  {
    authenticationValidationFailed:
      'Authentication validation failed with error: $ERROR',
    taskReceived: 'Task received: $TASK_TYPE',
    taskTypeUnknown: 'Unknown task type: $TASK_TYPE',
    notesCompared:
      'Nextcloud has $NOTE_COUNT notes: $CHANGED_COUNT to read, $DELETED_COUNT removed',
  },
);
