import { createLogs } from '../../common/logger/create-logs.helper';

export const pollingLogs = createLogs('pollingLogs', {
  // Scheduler
  cycleStarting: 'Polling cycle initiated',
  cycleComplete: 'Polling cycle completed with $COUNT integrations processed',
  integrationsDueForSync: 'Found $COUNT integrations due for synchronization',

  // Producer
  taskCreationStarting:
    'Creating initial task for user-integration $INTEGRATION_ID ($DOMAIN)',
  taskCreationComplete:
    'Initial task created and enqueued for integration $INTEGRATION_ID',
  taskCreationSkippedNoCreds:
    'Skipping task creation for integration $INTEGRATION_ID due to missing credentials.',
  taskCreationFailed:
    'Failed to create task for integration $INTEGRATION_ID ($DOMAIN): $ERROR',
  followUpTasksEnqueuing:
    'Enqueuing $COUNT follow-up tasks for user-integration $INTEGRATION_ID',
  followUpTasksEnqueued: 'Follow-up tasks enqueued successfully',

  // Processor
  taskProcessingStarting:
    'Processing task $TASK_TYPE for user-integration $INTEGRATION_ID',
  taskProcessingComplete:
    'Task $TASK_TYPE completed: $OUTPUT_COUNT outputs, $TASK_COUNT follow-up tasks',
  integrationInitializeStarting:
    'Initializing integration instance for $INTEGRATION_ID',
  integrationInitializeComplete:
    'Integration instance initialized successfully',

  // Service
  outputSavingStarting:
    'Saving $COUNT outputs to database for user-integration $INTEGRATION_ID',
  outputSavingComplete: 'Outputs saved successfully to database',
  contentShapeFallbackApplied:
    'Output for user-integration $INTEGRATION_ID (externalId $EXTERNAL_ID) was missing required content field(s) [$FIELDS] - applied fallback values',
  syncCompleteMarking:
    'Marking sync complete for user-integration $INTEGRATION_ID',
  syncCompleteMarked:
    'Sync marked complete, next sync scheduled for $NEXT_SYNC_AT',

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
