import { createLogs } from '../../../common/logger/create-logs.helper';

export const experimentWikipediaIngestionLogs = createLogs(
  'experimentWikipediaIngestionLogs',
  {
    constructorCalled: 'Constructor called',
    validateAuthenticationCalled: 'Validate authentication called',
    runTaskReceived: 'Run task received: $TASK_TYPE',
    runTaskRoutedStart: 'Run task routed to start',
    runTaskRoutedFetchArticle: 'Run task routed to fetchArticle',
    runTaskUnknownType: 'Run task received unknown type: $TASK_TYPE',
    startFanOutCreated:
      'Start task fanned out into $TASK_COUNT fetchArticle tasks from articles.json',
    fetchArticleSkippedAlreadyFetched:
      'Fetch article skipped because it was already ingested: $TITLE',
    fetchArticleStarted:
      'Fetch article started for $TITLE (category $CATEGORY)',
    fetchArticleRetrying:
      'Fetch article rate-limited, retrying $TITLE in $DELAY_MS ms (attempt $ATTEMPT)',
    fetchArticleFailed: 'Fetch article failed for $TITLE with error: $ERROR',
    fetchArticleMissing: 'Fetch article found no page for title: $TITLE',
    fetchArticleComplete:
      'Fetch article complete for $TITLE ($EXTRACT_LENGTH chars)',
  },
);
