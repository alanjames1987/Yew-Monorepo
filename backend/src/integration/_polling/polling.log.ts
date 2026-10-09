/**
 * ============================================================================
 * OVERVIEW
 * ============================================================================
 *
 * This file defines `pollingLogs`, one object holding every log message
 * string that `PollingScheduler`, `PollingProducer`, `PollingProcessor`, and
 * `PollingService` write, grouped by which of those four classes writes
 * each message. Nothing here decides when to log - `pollingLogs` is just
 * the wording, with `$PLACEHOLDER` tokens that get filled in with real
 * values (like a specific `userIntegrationId` or error message) at the
 * moment one of those four classes actually calls `.replace(vars)` on a
 * message and logs it.
 *
 * ============================================================================
 * STEP BY STEP
 * ============================================================================
 *
 * Built via createLogs() (common/logger/create-logs.helper.ts), which turns
 * this object into { key: { code, message, replace(vars) } } - `code` is
 * `pollingLogs.<key>` (e.g. 'pollingLogs.cycleStarting'), and `.replace(vars)`
 * fills in the $PLACEHOLDER tokens in each message (camelCase key ->
 * $SCREAMING_SNAKE token, e.g. { taskType } fills in $TASK_TYPE).
 *
 * Grouped by the comments already in the object below, matching which file
 * in this directory calls each group:
 *
 * 1. Scheduler group (cycleStarting, cycleComplete, integrationsDueForSync)
 *    - emitted by polling.scheduler.ts's checkForDuePolls().
 *
 * 2. Producer group (taskCreationStarting through followUpTasksEnqueued) -
 *    emitted by polling.producer.ts's createInitialPollTask/
 *    enqueueFollowUpTasks.
 *
 * 3. Queue-level group (queueError, jobFailed, jobStalled,
 *    duplicateJobCollisionFreed, queueCleanupSweepComplete) - emitted by
 *    polling.producer.ts's onModuleInit() Bull event listeners and
 *    cleanFinishedJobs(). Deliberately separate from the Producer group
 *    above: these catch Bull/Redis-level problems (a dropped connection, a
 *    worker dying mid-task) that never pass through our own try/catch
 *    blocks at all.
 *
 * 4. Processor group (taskProcessingStarting through
 *    integrationShutdownFailed) - emitted by polling.processor.ts's
 *    handleTask().
 *
 * 5. Service group (outputSavingStarting through syncStateUpdated) -
 *    emitted by polling.service.ts's saveOutput()/updateLastSyncAt()/
 *    updateSyncState().
 *
 * 6. Loader group (integrationNotFound) - emitted by polling.processor.ts
 *    when IntegrationLoaderService.getInstance() returns undefined.
 *
 * 7. Errors group (taskProcessingFailed, integrationLoadFailed,
 *    outputSavingFailed, unexpectedError) - the failure-path counterparts to
 *    groups 1-5 above, one per catch block across this directory.
 */

import { createLogs } from '../../common/logger/create-logs.helper';

export const pollingLogs = createLogs('pollingLogs', {
  // Scheduler
  cycleStarting: 'Polling cycle initiated',
  cycleComplete: 'Polling cycle completed: $COUNT',
  integrationsDueForSync: 'Found $COUNT integrations due for synchronization',

  // Producer
  taskCreationStarting:
    'Creating initial task for user-integration $INTEGRATION_ID ($DOMAIN)',
  taskCreationComplete:
    'Initial task created and enqueued for integration $INTEGRATION_ID (job $JOB_ID)',
  taskCreationSkippedNoCreds:
    'Skipping task creation for integration $INTEGRATION_ID due to missing credentials.',
  taskCreationFailed:
    'Failed to create task for integration $INTEGRATION_ID ($DOMAIN): $ERROR',
  followUpTasksEnqueuing:
    'Enqueuing $COUNT follow-up tasks for user-integration $INTEGRATION_ID',
  followUpTasksEnqueued:
    'Follow-up tasks enqueued successfully (job ids: $JOB_IDS)',

  // Queue-level (Bull/Redis health, not task-level - see Queue.on() in
  // PollingProducer). These catch problems that never reach our own
  // try/catch blocks, e.g. a Redis connection drop or a worker dying
  // mid-task.
  queueError: 'Bull queue error on task-runner: $ERROR',
  jobFailed:
    'Job $JOB_ID ($TASK_TYPE) failed for user-integration $INTEGRATION_ID after all attempts: $ERROR',
  jobStalled:
    'Job $JOB_ID stalled (worker likely died or hung mid-task) for user-integration $INTEGRATION_ID',
  duplicateJobCollisionFreed:
    'Duplicate jobId collision on $JOB_ID - existing job was already $STATE and should have been removed on finish, but was not. Removed it now to unblock future retries of this exact task.',
  queueCleanupSweepComplete:
    'Queue cleanup sweep ($REASON): removed $COMPLETED_REMOVED completed and $FAILED_REMOVED failed jobs older than $GRACE_MS ms',

  // Processor
  taskProcessingStarting:
    'Processing task $TASK_TYPE for user-integration $INTEGRATION_ID',
  taskProcessingComplete:
    'Task $TASK_TYPE completed: $OUTPUT_COUNT outputs, $TASK_COUNT follow-up tasks',
  integrationInitializeStarting:
    'Initializing integration instance for $INTEGRATION_ID',
  integrationInitializeComplete:
    'Integration instance initialized successfully',
  integrationShutdownFailed:
    'Failed to shut down integration instance for user-integration $INTEGRATION_ID: $ERROR',

  // Service
  outputSavingStarting:
    'Saving $COUNT outputs to database for user-integration $INTEGRATION_ID',
  outputSavingComplete: 'Outputs saved successfully to database',
  contentShapeFallbackApplied:
    'Output for user-integration $INTEGRATION_ID (externalId $EXTERNAL_ID) was missing required content field(s) [$FIELDS] - applied fallback values',
  elasticsearchIndexingFailed:
    'Failed to index content $CONTENT_ID into Elasticsearch for user-integration $INTEGRATION_ID (Postgres write already succeeded): $ERROR',
  syncCompleteMarking:
    'Marking sync complete for user-integration $INTEGRATION_ID',
  syncCompleteMarked:
    'Sync marked complete, next sync scheduled for $NEXT_SYNC_AT',
  syncStateUpdated:
    'Sync state updated for user-integration $INTEGRATION_ID with keys: $KEYS',

  // Loader
  integrationNotFound: 'Integration plugin not found for domain $DOMAIN',

  // Errors
  taskProcessingFailed:
    'Task $TASK_TYPE failed for user-integration $INTEGRATION_ID: $ERROR',
  integrationLoadFailed:
    'Failed to load integration plugin for domain $DOMAIN: $ERROR',
  outputSavingFailed:
    'Failed to save outputs for user-integration $INTEGRATION_ID: $ERROR',
  unexpectedError: 'Unexpected error during polling operation: $ERROR',
});
