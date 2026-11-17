import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * RAG Config History Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const ragConfigHistoryLogs = createLogs('ragConfigHistoryLogs', {
  // recordSnapshot (write hook)
  recordSnapshotComplete:
    'RAG config history snapshot $ID recorded for ragConfigId: $RAG_CONFIG_ID and userId: $USER_ID',
  recordSnapshotFailed:
    'RAG config history snapshot failed for ragConfigId: $RAG_CONFIG_ID with error: $ERROR',

  // readMany
  readManyStarting:
    'RAG config history list retrieval initiated for userId: $USER_ID',
  readManyComplete:
    'RAG config history list retrieval completed with total: $TOTAL',
});
