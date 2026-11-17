import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * Agent Config History Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const agentConfigHistoryLogs = createLogs('agentConfigHistoryLogs', {
  // recordSnapshot (write hook)
  recordSnapshotComplete:
    'Agent config history snapshot $ID recorded for agentConfigId: $AGENT_CONFIG_ID and userId: $USER_ID',
  // A history-write failure must never break the parent create/update - it is
  // caught and logged here instead of propagating.
  recordSnapshotFailed:
    'Agent config history snapshot failed for agentConfigId: $AGENT_CONFIG_ID with error: $ERROR',

  // readMany
  readManyStarting:
    'Agent config history list retrieval initiated for userId: $USER_ID',
  readManyComplete:
    'Agent config history list retrieval completed with total: $TOTAL',
});
