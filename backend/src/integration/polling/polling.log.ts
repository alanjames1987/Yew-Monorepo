import { createLogs } from '../../common/logger/create-logs.helper';

export const pollingLogs = createLogs('pollingLogs', {
  // Scheduler
  cycleStarting: 'Polling cycle initiated',
  cycleComplete: 'Polling cycle completed with $COUNT integrations processed',
  integrationsDueForSync: 'Found $COUNT integrations due for synchronization',

  // Producer
  taskCreationStarting:
    'Creating initial task for integration $INTEGRATION_ID ($DOMAIN)',
  taskCreationComplete:
    'Initial task created and enqueued for integration $INTEGRATION_ID',
  taskCreationFailed:
    'Failed to create task for integration $INTEGRATION_ID ($DOMAIN): $ERROR',
  followUpTasksEnqueuing:
    'Enqueuing $COUNT follow-up tasks for integration $INTEGRATION_ID',
  followUpTasksEnqueued: 'Follow-up tasks enqueued successfully',

  // Processor
  taskProcessingStarting:
    'Processing task $TASK_TYPE for integration $INTEGRATION_ID',
  taskProcessingComplete:
    'Task $TASK_TYPE completed: $OUTPUT_COUNT outputs, $TASK_COUNT follow-up tasks',
  integrationLoadStarting: 'Loading integration plugin for domain $DOMAIN',
  integrationLoadComplete:
    'Integration plugin loaded successfully for domain $DOMAIN',
  integrationInitializeStarting:
    'Initializing integration instance for $INTEGRATION_ID',
  integrationInitializeComplete:
    'Integration instance initialized successfully',

  // Service
  outputSavingStarting:
    'Saving $COUNT outputs to database for integration $INTEGRATION_ID',
  outputSavingComplete: 'Outputs saved successfully to database',
  syncCompleteMarking: 'Marking sync complete for integration $INTEGRATION_ID',
  syncCompleteMarked:
    'Sync marked complete, next sync scheduled for $NEXT_SYNC_AT',

  // Loader
  integrationLoadStarting: 'Loading integration plugin for domain $DOMAIN',
  integrationLoadComplete:
    'Integration plugin loaded successfully for domain $DOMAIN',
  integrationNotFound: 'Integration plugin not found for domain $DOMAIN',

  // Errors
  taskProcessingFailed:
    'Task $TASK_TYPE failed for integration $INTEGRATION_ID: $ERROR',
  integrationLoadFailed:
    'Failed to load integration plugin for domain $DOMAIN: $ERROR',
  outputSavingFailed:
    'Failed to save outputs for integration $INTEGRATION_ID: $ERROR',
  unexpectedError: 'Unexpected error during polling operation: $ERROR',
});
