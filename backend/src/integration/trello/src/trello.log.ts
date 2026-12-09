import { createLogs } from '../../../common/logger/create-logs.helper';

export const trelloLogs = createLogs('trelloLogs', {
  authenticationValidated: 'Authentication validated as $USERNAME',
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
  runTaskReceived: 'Run task received: $TASK_TYPE',
  runTaskUnknownType: 'Run task received unknown type: $TASK_TYPE',
  startComplete:
    'Found $BOARD_COUNT boards to index; $CHANGED_COUNT changed since the last sync, $REMOVED_ID_COUNT cards removed with their boards',
  syncBoardInvalidPayload: 'Skipped board sync - task payload has no boardId',
  syncBoardComplete:
    'Board $BOARD_ID: $CARD_COUNT cards, $SAVED_COUNT new or changed, $DELETE_COUNT removed',
});
