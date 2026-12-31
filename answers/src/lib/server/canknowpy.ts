import * as privateEnv from '$app/env/private';

// Settings declared in src/env.ts, looked up by name.
const env = privateEnv as unknown as Record<string, string | undefined>;
import { error } from '@sveltejs/kit';

// The only place this app talks to Canknowpy. Every call goes to the normal Canknowpy
// API (api.canknowpy.com) as the answers account, using its API key - the
// visitor's browser never sees the key, the account, or which sources and
// configs are used. Those all come from this server's environment, so the
// page never fetches integration or config lists.

function required(name: string): string {
  const value = env[name]?.trim();
  if (!value) {
    throw error(503, `Answers is not configured (${name} is missing)`);
  }
  return value;
}

function optional(name: string): string | undefined {
  return env[name]?.trim() || undefined;
}

function apiUrl(path: string): URL {
  return new URL(path, optional('CANKNOWPY_API_URL') ?? 'https://api.canknowpy.com');
}

// The key, plus the visitor's address in X-Forwarded-For. The backend
// trusts one proxy hop, so it records the visitor (not this server) as where
// each search came from (search_query.ip_address).
function authHeaders(clientIp: string): Record<string, string> {
  return {
    Authorization: `Bearer ${required('CANKNOWPY_API_KEY')}`,
    'X-Forwarded-For': clientIp,
  };
}

// The saved search every visitor question becomes (POST /v1/search-query):
// the question plus the fixed sources and configs.
export async function createSearch(
  q: string,
  clientIp: string,
): Promise<string> {
  const integrationIds = required('CANKNOWPY_INTEGRATION_IDS')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

  const body: Record<string, unknown> = {
    q,
    inUserIntegrationIds: integrationIds,
  };
  const configs: Record<string, string> = {
    embeddingConfigId: 'CANKNOWPY_EMBEDDING_CONFIG_ID',
    rerankConfigId: 'CANKNOWPY_RERANK_CONFIG_ID',
    ragConfigId: 'CANKNOWPY_RAG_CONFIG_ID',
    agentConfigId: 'CANKNOWPY_AGENT_CONFIG_ID',
    citationConfigId: 'CANKNOWPY_CITATION_CONFIG_ID',
  };
  for (const [field, envName] of Object.entries(configs)) {
    const id = optional(envName);
    if (id) body[field] = id;
  }

  const response = await fetch(apiUrl('/v1/search-query'), {
    method: 'POST',
    headers: { ...authHeaders(clientIp), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw error(502, 'Search failed');
  }
  const data = await response.json();
  return data.result.id;
}

// Only what the page shows - never the account's user id, integration ids
// or raw content.
export interface AnswerResult {
  id: string;
  title: string;
  url: string | null;
  snippet: string;
}

export async function readResults(
  searchQueryId: string,
  skip: number,
  limit: number,
  clientIp: string,
): Promise<{ total: number; results: AnswerResult[] }> {
  const url = apiUrl('/v1/search/results');
  url.searchParams.set('searchQueryId', searchQueryId);
  url.searchParams.set('skip', String(skip));
  url.searchParams.set('limit', String(limit));

  const response = await fetch(url, { headers: authHeaders(clientIp) });
  if (!response.ok) {
    throw error(response.status === 404 ? 404 : 502, 'Search failed');
  }
  const data = await response.json();

  const results: AnswerResult[] = (data.results ?? []).map(
    (result: Record<string, any>) => {
      const content = result.content ?? {};
      const source = typeof content.source === 'string' ? content.source : '';
      return {
        id: result.id,
        title: String(content.title || 'Untitled').slice(0, 200),
        url: /^https?:\/\//.test(source) ? source : null,
        snippet: String(
          content.summary || content.body || result.searchableText || '',
        ).slice(0, 300),
      };
    },
  );
  return { total: data.pagination?.total ?? results.length, results };
}

// Fields the backend includes in stream events that describe the account,
// not the answer: the config (with its user id and prompt) and any user id.
const PRIVATE_EVENT_FIELDS = [
  'ragConfig',
  'agentConfig',
  'citationConfig',
  'userId',
];

// Rewrites each `data:` line of a server-sent event stream without the
// private fields. Lines are buffered until complete, since a network chunk
// can end mid-line.
function stripPrivateFields(): TransformStream<Uint8Array, Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffered = '';

  const clean = (line: string): string => {
    if (!line.startsWith('data:')) return line;
    try {
      const event = JSON.parse(line.slice(5));
      if (event && typeof event === 'object') {
        for (const field of PRIVATE_EVENT_FIELDS) delete event[field];
      }
      return `data: ${JSON.stringify(event)}`;
    } catch {
      return line;
    }
  };

  return new TransformStream({
    transform(chunk, controller) {
      buffered += decoder.decode(chunk, { stream: true });
      const lines = buffered.split('\n');
      buffered = lines.pop() ?? '';
      if (lines.length > 0) {
        controller.enqueue(encoder.encode(lines.map(clean).join('\n') + '\n'));
      }
    },
    flush(controller) {
      buffered += decoder.decode();
      if (buffered) controller.enqueue(encoder.encode(clean(buffered)));
    },
  });
}

// The summary and agent answers are server-sent event streams. Relay the
// backend's stream through, minus the private fields above, so the page
// reads the same events the main Canknowpy frontend does.
export async function relayStream(
  path: '/v1/search/rag' | '/v1/search/agent',
  searchQueryId: string,
  signal: AbortSignal,
  clientIp: string,
): Promise<Response> {
  const url = apiUrl(path);
  url.searchParams.set('searchQueryId', searchQueryId);

  const upstream = await fetch(url, {
    headers: { ...authHeaders(clientIp), Accept: 'text/event-stream' },
    signal,
  });
  if (!upstream.ok || !upstream.body) {
    throw error(upstream.status === 404 ? 404 : 502, 'Answer unavailable');
  }
  return new Response(upstream.body.pipeThrough(stripPrivateFields()), {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readSearchQueryId(url: URL): string {
  const id = url.searchParams.get('searchQueryId') ?? '';
  if (!UUID.test(id)) {
    throw error(400, 'searchQueryId must be a UUID');
  }
  return id;
}
