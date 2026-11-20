import { env } from './env';

export interface SearchOptions {
  query: string;
  userIntegrationIds: string[];
  limit?: number;
  embeddingConfigIds?: string[];
  // No longer selectable via the public API - Trello card QYTBsIfA
  // removed inEngines/ninEngines along with the legacy Postgres engine,
  // so search now always fuses both OpenSearch text engines
  // together unconditionally. This option is kept only so existing
  // call sites fail loudly (see the check in search() below) instead of
  // silently getting both-engines-fused results while believing they
  // isolated one. To A/B opensearch vs opensearch_chunks again, you'd
  // need to temporarily hardcode a single-engine DEFAULT_SEARCH_ENGINES
  // in search.service.ts and restart the backend between runs - there's
  // no live request-level override anymore.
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
 * Runs a search on the LOCAL backend. A search is two calls (Trello
 * qpjOXRxe): POST /v1/search-query saves it, then GET /v1/search/results
 * runs it by id. One gotcha confirmed the hard way against this exact API
 * (see Trello epic https://trello.com/c/REsMh2fs): non-vector search never
 * scopes to an integration on its own - userIntegrationIds is required here,
 * not optional, or results get drowned out by whichever domain has the most
 * volume (confirmed: Gmail).
 */
export async function search({
  query,
  userIntegrationIds,
  limit = 10,
  embeddingConfigIds,
  engine,
}: SearchOptions): Promise<SearchResponse> {
  if (!userIntegrationIds.length) {
    throw new Error('search() requires at least one userIntegrationId - unscoped queries get drowned out by Gmail volume');
  }

  if (engine !== undefined) {
    throw new Error(
      'search() no longer supports selecting an engine - search ' +
      'always fuses both OpenSearch text engines together now (Trello ' +
      'card QYTBsIfA removed inEngines/ninEngines). Remove the `engine` ' +
      'option from this call; see the SearchOptions.engine comment for ' +
      'how to A/B engines again if you need to.',
    );
  }

  // The backend takes ONE embeddingConfigId. This used to send a plural
  // `embeddingConfigIds`, which the backend silently stripped, so vector
  // search never actually ran from here. Fail loudly on more than one.
  if (embeddingConfigIds && embeddingConfigIds.length > 1) {
    throw new Error('search() takes at most one embeddingConfigId - the backend runs a single vector search per request');
  }

  env.requireTestUser();

  const body: Record<string, unknown> = {
    q: query,
    inUserIntegrationIds: userIntegrationIds,
  };
  if (embeddingConfigIds?.length) {
    body.embeddingConfigId = embeddingConfigIds[0];
  }

  // One retry on a transient connection-level failure (not an HTTP error
  // status - those aren't retried, since retrying a real 4xx/5xx just
  // hides a real bug). Confirmed the hard way: an eval run of hundreds of
  // queries hit a one-off "socket closed" on a single query right after a
  // backend restart and crashed the whole multi-minute run over it.
  const withRetry = async (url: string, init: RequestInit) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, { ...init, signal: AbortSignal.timeout(120000) });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(`search failed ${res.status}: ${JSON.stringify(json)}`);
        }
        return json;
      } catch (err) {
        if (attempt === 1 || err instanceof Error && err.message.startsWith('search failed')) throw err;
      }
    }
    throw new Error('unreachable');
  };

  // Retrying the POST can at worst leave one extra saved search behind; the
  // results call is a pure read.
  const created = await withRetry(`${env.backendUrl}/v1/search-query`, {
    method: 'POST',
    headers: { Cookie: env.testUserSessionCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const params = new URLSearchParams({
    searchQueryId: created.result.id,
    limit: String(limit),
  });
  return (await withRetry(`${env.backendUrl}/v1/search/results?${params.toString()}`, {
    headers: { Cookie: env.testUserSessionCookie },
  })) as SearchResponse;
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
