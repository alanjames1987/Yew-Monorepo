import { createLogs } from '../../../common/logger/create-logs.helper';

export const outlookCalendarLogs = createLogs('outlookCalendarLogs', {
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
  taskReceived: 'Task received: $TASK_TYPE',
  taskTypeUnknown: 'Unknown task type: $TASK_TYPE',
  windowMoved:
    'Outlook Calendar is listed again, now up to $WINDOW_END, after reading the last changes',
  deltaExpired:
    'Outlook no longer knows what changed in the calendar, so it is listed again',
});
