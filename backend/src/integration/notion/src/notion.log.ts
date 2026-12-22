import { createLogs } from '../../../common/logger/create-logs.helper';

export const notionLogs = createLogs('notionLogs', {
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
  taskReceived: 'Task received: $TASK_TYPE',
  taskTypeUnknown: 'Unknown task type: $TASK_TYPE',
  pagesCompared:
    'Notion shares $PAGE_COUNT pages: $CHANGED_COUNT to read, $MISSING_COUNT missing to check',
});
