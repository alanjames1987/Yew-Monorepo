import { createLogs } from '../../common/logger/create-logs.helper';

export const issueTrackerLogs = createLogs('issueTrackerLogs', {
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
  taskReceived: 'Task received: $TASK_TYPE',
  taskTypeUnknown: 'Unknown task type: $TASK_TYPE',
  issuesListed:
    'Listed page $PAGE of $PROJECT: $ISSUE_COUNT issues, $CHANGED_COUNT new or changed',
  missingIssuesRemoved: 'Removed $DELETED_COUNT issues no longer in $PROJECT',
  projectNotFound:
    'Skipped project $PROJECT: it was not found, so its saved issues are removed',
});
