import { createLogs } from '../../../common/logger/create-logs.helper';

export const nextcloudTalkPasswordLogs = createLogs(
  'nextcloudTalkPasswordLogs',
  {
    authenticationValidated: 'Authentication validated as $USERNAME',
    authenticationValidationFailed:
      'Authentication validation failed with error: $ERROR',
    runTaskReceived: 'Run task received: $TASK_TYPE',
    runTaskUnknownType: 'Run task received unknown type: $TASK_TYPE',
    startComplete:
      'Found $ROOM_COUNT conversations to index; $CHANGED_COUNT to read, $REMOVED_ID_COUNT messages removed with their conversations',
    syncRoomInvalidPayload:
      'Skipped conversation sync - task payload has no token',
    syncRoomUnavailable:
      'Skipped conversation $TOKEN - Nextcloud answered HTTP $STATUS (left, deleted, or behind a lobby)',
    syncRoomComplete:
      'Conversation $TOKEN: read $READ_COUNT messages after $AFTER_ID, $SAVED_COUNT saved, $DELETE_COUNT removed, more to read: $HAS_MORE',
  },
);
