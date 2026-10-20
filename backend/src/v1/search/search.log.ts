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

  // GET /search/summary - see search-summary.service.ts
  summaryStarting:
    'Search summary initiated with RAG config $RAG_CONFIG_ID for query: $QUERY',
  summarySkippedNoResults:
    'Search summary skipped for RAG config $RAG_CONFIG_ID: search returned 0 results',
  summaryComplete:
    'Search summary completed with RAG config $RAG_CONFIG_ID from $COUNT results',
  summaryFailed: 'Search summary failed: $ERROR',
});
