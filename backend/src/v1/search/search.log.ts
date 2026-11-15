import { createLogs } from '../../common/logger/create-logs.helper';

export const searchLogs = createLogs('searchLogs', {
  searchStarting: 'Search initiated with query: $QUERY',
  searchComplete: 'Search completed: returned $COUNT results',
  searchUnexpectedError: 'Unexpected error during search operation: $ERROR',

  // Rerank stage (GET /search, rerankConfigId) - all three are best-effort:
  // a rerank problem never fails the search, it falls back to fusion order.
  rerankApplied:
    'Reranked top $WINDOW candidates with rerank config $RERANK_CONFIG_ID',
  rerankConfigSkipped:
    'Rerank skipped - config $RERANK_CONFIG_ID could not be loaded: $ERROR',
  rerankFailed:
    'Rerank failed for config $RERANK_CONFIG_ID, falling back to fusion order: $ERROR',

  // Per-engine strategy logging - additive to the top-level lines above,
  // so it's visible which engine(s) actually ran and how each individually
  // did (useful the moment one engine is slow/down, or two disagree).
  opensearchSearchStarting: 'OpenSearch search starting with query: $QUERY',
  opensearchSearchComplete:
    'OpenSearch search completed: returned $COUNT results',
  opensearchSearchFailed: 'OpenSearch search failed: $ERROR',

  // GET /search/summary - see search-summary.service.ts
  summaryStarting:
    'Search summary initiated with RAG config $RAG_CONFIG_ID for query: $QUERY',
  summarySkippedNoResults:
    'Search summary skipped for RAG config $RAG_CONFIG_ID: search returned 0 results',
  summaryComplete:
    'Search summary completed with RAG config $RAG_CONFIG_ID from $COUNT results',
  // The token budget dropped the lowest-ranked passages - visible, never
  // silent (see buildSearchSummaryUserPrompt).
  summaryContextTrimmed:
    'Search summary context budget dropped $DROPPED of $TOTAL passages; summarizing top $COUNT',
  summaryFailed: 'Search summary failed: $ERROR',
  // Post-hoc citation scoring (GET /search/summary, citationConfigId) -
  // best-effort: a failure returns no sources, never fails the summary.
  citationComplete:
    'Citation scoring complete with config $CITATION_CONFIG_ID: $COUNT sources cited',
  citationFailed:
    'Citation scoring failed for config $CITATION_CONFIG_ID: $ERROR',
});
