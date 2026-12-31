import { defineEnvVars } from '@sveltejs/kit/env';

// Every setting is read when the server starts (not at build time), so one
// image runs anywhere. All are optional here: a missing required setting
// (the API key, the integration ids) answers with a clear 503 from
// src/lib/server/canknowpy.ts instead of stopping the server. See .env.example.
const optional = (value: string | undefined) => value?.trim() || undefined;

const setting = (description: string) => ({ schema: optional, description });

export const variables = defineEnvVars({
  CANKNOWPY_API_URL: setting('Canknowpy API base URL (default https://api.canknowpy.com)'),
  CANKNOWPY_API_KEY: setting('API key of the answers account'),
  CANKNOWPY_INTEGRATION_IDS: setting('Comma-separated integration ids to search'),
  CANKNOWPY_EMBEDDING_CONFIG_ID: setting('Embedding config id'),
  CANKNOWPY_RERANK_CONFIG_ID: setting('Rerank config id'),
  CANKNOWPY_RAG_CONFIG_ID: setting('Summary (rag) config id'),
  CANKNOWPY_AGENT_CONFIG_ID: setting('Agent config id'),
  CANKNOWPY_CITATION_CONFIG_ID: setting('Citation config id'),
  RATE_LIMIT_SEARCHES_PER_MINUTE: setting('Searches per visitor per minute'),
  RATE_LIMIT_SUMMARIES_PER_HOUR: setting('Summaries per visitor per hour'),
  RATE_LIMIT_AGENT_PER_HOUR: setting('Agent answers per visitor per hour'),
  AGENT_DAILY_CAP: setting('Agent answers per day across all visitors'),
});
