import { createLogs } from '../../common/logger/create-logs.helper';

/**
 * Task Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const userIntegrationContentTaskLogs = createLogs(
  'userIntegrationContentTaskLogs',
  {
    readManyStarting: 'Task list retrieval initiated for userId: $USER_ID',
    readManyComplete: 'Task list retrieval completed with total: $TOTAL',
    readOneNotFoundError: 'Task not found for id: $ID',
    // Mirror-side (written off Bull events by TaskMirrorService).
    mirrorError: 'Task mirror write failed for bullJobId $JOB_ID: $ERROR',
    reconcileStalledComplete: 'Reconciled $COUNT stalled task(s)',
  },
);
