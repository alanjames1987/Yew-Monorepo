import { createLogs } from '../../common/logger/create-logs.helper';

export const caldavCalendarLogs = createLogs('caldavCalendarLogs', {
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
  taskReceived: 'Task received: $TASK_TYPE',
  taskTypeUnknown: 'Unknown task type: $TASK_TYPE',
  calendarCompared:
    'Calendar $CALENDAR has $EVENT_COUNT events: $CHANGED_COUNT to read, $DELETED_COUNT removed',
});
