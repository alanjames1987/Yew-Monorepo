import { env } from './env';

export interface SearchOptions {
  query: string;
  userIntegrationIds: string[];
  limit?: number;
  embeddingConfigIds?: string[];
  // 'opensearch' (default) | 'opensearch_chunks' (experimental, see
  // SearchEngine.OPENSEARCH_CHUNKS) - lets run-eval.ts A/B the two
  // engines against the same golden set. An array runs BOTH engines
  // together in one request, fused by the backend's own mergeRankedLists -
  // see the Trello epic's "fuse old + new" experiment.
  engine?: string | string[];
}

export interface SearchResultItem {
  id: string;
  content?: { source?: string; title?: string };
  [key: string]: unknown;
}

export interface SearchResponse {
  results: SearchResultItem[];
  [key: string]: unknown;
}

/**
 * Calls the LOCAL backend's /v1/search. Two gotchas confirmed the hard way
 * against this exact API (see Trello epic https://trello.com/c/REsMh2fs):
 * the SearchEngine enum is 'postgres'/'opensearch' only (not the legacy
 * 'elasticsearch' name), and non-vector search never scopes to an
 * integration on its own - userIntegrationIds is required here, not
 * optional, or results get drowned out by whichever domain has the most
 * volume (confirmed: Gmail).
 */
export async function search({
  query,
  userIntegrationIds,
  limit = 10,
  embeddingConfigIds,
  engine = 'opensearch',
}: SearchOptions): Promise<SearchResponse> {
  if (!userIntegrationIds.length) {
    throw new Error('search() requires at least one userIntegrationId - unscoped queries get drowned out by Gmail volume');
  }

  env.requireTestUser();

  const params = new URLSearchParams();
  params.set('q', query);
  params.set('limit', String(limit));
  for (const e of Array.isArray(engine) ? engine : [engine]) {
    params.append('inEngines', e);
  }
  for (const id of userIntegrationIds) {
    params.append('inUserIntegrationIds', id);
  }
  if (embeddingConfigIds?.length) {
    params.set('embeddingConfigIds', embeddingConfigIds.join(','));
  }

  const url = `${env.backendUrl}/v1/search?${params.toString()}`;

  // One retry on a transient connection-level failure (not an HTTP error
  // status - those aren't retried, since retrying a real 4xx/5xx just
  // hides a real bug). Confirmed the hard way: an eval run of hundreds of
  // queries hit a one-off "socket closed" on a single query right after a
  // backend restart and crashed the whole multi-minute run over it.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { Cookie: env.testUserSessionCookie },
        signal: AbortSignal.timeout(120000),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(`search failed ${res.status}: ${JSON.stringify(body)}`);
      }
      return body as SearchResponse;
    } catch (err) {
      if (attempt === 1 || err instanceof Error && err.message.startsWith('search failed')) throw err;
    }
  }
  throw new Error('unreachable');
}

/** Returns the backend's reported uptime in seconds, or null if unreachable. */
export async function getUptime(): Promise<number | null> {
  try {
    // Not versioned - HealthController is @Controller('health'), no /v1 prefix.
    const res = await fetch(`${env.backendUrl}/health`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const body = await res.json();
    return typeof body.uptime === 'number' ? body.uptime : null;
  } catch {
    return null;
  }
}

export async function healthCheck(): Promise<boolean> {
  return (await getUptime()) !== null;
}
