import { env } from './env';

export interface SearchOptions {
  query: string;
  userIntegrationIds: string[];
  limit?: number;
  embeddingConfigIds?: string[];
  // No longer selectable via the public API - Trello card QYTBsIfA
  // removed inEngines/ninEngines along with the legacy Postgres engine,
  // so GET /v1/search now always fuses both OpenSearch text engines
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
 * Calls the LOCAL backend's /v1/search. One gotcha confirmed the hard way
 * against this exact API (see Trello epic https://trello.com/c/REsMh2fs):
 * non-vector search never scopes to an integration on its own -
 * userIntegrationIds is required here, not optional, or results get
 * drowned out by whichever domain has the most volume (confirmed: Gmail).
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
      'search() no longer supports selecting an engine - GET /v1/search ' +
      'always fuses both OpenSearch text engines together now (Trello ' +
      'card QYTBsIfA removed inEngines/ninEngines). Remove the `engine` ' +
      'option from this call; see the SearchOptions.engine comment for ' +
      'how to A/B engines again if you need to.',
    );
  }

  env.requireTestUser();

  const params = new URLSearchParams();
  params.set('q', query);
  params.set('limit', String(limit));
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
