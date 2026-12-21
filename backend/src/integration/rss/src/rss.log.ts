import { createLogs } from '../../../common/logger/create-logs.helper';

export const rssLogs = createLogs('rssLogs', {
  authenticationValidationFailed:
    'Authentication validation failed with error: $ERROR',
  taskReceived: 'Task received: $TASK_TYPE',
  taskTypeUnknown: 'Unknown task type: $TASK_TYPE',
  feedUnchanged: '$FEED_URL has not changed',
  feedRead:
    'Read $FEED_URL: $ARTICLE_COUNT articles, $CHANGED_COUNT new or changed',
});
