import { createLogs } from '../../common/logger/create-logs.helper';

export const searchLogs = createLogs('searchLogs', {
  searchStarting: 'Search initiated with query: $QUERY',
  searchComplete: 'Search completed: returned $COUNT results',
  searchUnexpectedError: 'Unexpected error during search operation: $ERROR',

  // Per-engine strategy logging - additive to the top-level lines above,
  // so it's visible which engine(s) actually ran and how each individually
  // did (useful the moment one engine is slow/down, or two disagree).
  postgresSearchStarting: 'Postgres search starting with query: $QUERY',
  postgresSearchComplete: 'Postgres search completed: returned $COUNT results',
  postgresSearchFailed: 'Postgres search failed: $ERROR',

  elasticsearchSearchStarting:
    'Elasticsearch search starting with query: $QUERY',
  elasticsearchSearchComplete:
    'Elasticsearch search completed: returned $COUNT results',
  elasticsearchSearchFailed: 'Elasticsearch search failed: $ERROR',
});
