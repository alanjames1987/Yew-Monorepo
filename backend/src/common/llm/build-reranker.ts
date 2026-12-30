import { checkModelAddress } from './check-model-address';

export class UnsupportedRerankProviderError extends Error {
  constructor(public provider: string) {
    super(`Unsupported rerank provider '${provider}'`);
    this.name = 'reranker.unsupportedProvider';
  }
}

// Provider routing keys rerank() supports - the reranker counterpart of
// build-chat-model.ts, used by rerank_config. Unlike chat models, reranking
// has no usable LangChain.js abstraction (only Cohere is wrapped there), and
// every provider below speaks a Cohere-compatible /rerank wire shape, so this
// is a thin direct-HTTP dispatch rather than a framework adapter. Exported so
// DTO docs and tests can list them.
export const RERANK_PROVIDERS = [
  'infinity',
  'cohere',
  'jina',
  'voyage',
] as const;

export type RerankProvider = (typeof RERANK_PROVIDERS)[number];

// The candidate window: how many top fused search results get fed into the
// reranker (distinct from a config's topN, which is how many come back out).
// It is the dominant lever on rerank latency on the synchronous search path,
// so it is admin-tunable per rerank_config but bounded by a hard ceiling an
// accidental value can't exceed. DEFAULT applies when a config leaves it
// unset.
export const RERANK_DEFAULT_CANDIDATE_LIMIT = 200;
export const RERANK_MAX_CANDIDATE_LIMIT = 1000;

// Per-provider wire differences folded over the common Cohere-shaped
// /rerank call: endpoint path, the "how many to return" key, where the
// result array lives in the response body, and whether an
// Authorization: Bearer <apiKey> header is required. Infinity (self-hosted)
// needs no auth; the hosted providers do.
interface ProviderSpec {
  // null => a baseUrl must be supplied by the config (infinity is self-hosted)
  defaultBaseUrl: string | null;
  path: string;
  topKey: 'top_n' | 'top_k';
  resultsKey: 'results' | 'data';
  requiresAuth: boolean;
}

const PROVIDER_SPECS: Record<RerankProvider, ProviderSpec> = {
  infinity: {
    defaultBaseUrl: null,
    path: '/rerank',
    topKey: 'top_n',
    resultsKey: 'results',
    requiresAuth: false,
  },
  cohere: {
    defaultBaseUrl: 'https://api.cohere.com',
    path: '/v2/rerank',
    topKey: 'top_n',
    resultsKey: 'results',
    requiresAuth: true,
  },
  jina: {
    defaultBaseUrl: 'https://api.jina.ai',
    path: '/v1/rerank',
    topKey: 'top_n',
    resultsKey: 'results',
    requiresAuth: true,
  },
  voyage: {
    defaultBaseUrl: 'https://api.voyageai.com',
    path: '/v1/rerank',
    topKey: 'top_k',
    resultsKey: 'data',
    requiresAuth: true,
  },
};

export interface RerankResult {
  // Index into the `documents` array passed to rerank()
  index: number;
  relevanceScore: number;
}

export interface RerankOptions {
  // How many top results to return (maps to top_n / top_k per provider)
  topN?: number;
  signal?: AbortSignal;
}

function isRerankProvider(provider: string): provider is RerankProvider {
  return (RERANK_PROVIDERS as readonly string[]).includes(provider);
}

/**
 * One Cohere-compatible /rerank call, provider differences folded into
 * PROVIDER_SPECS. Returns [{ index, relevanceScore }] in the order the
 * provider sorted them (relevance descending). Constructing the request
 * makes no network call by itself - this IS the call, so it is also what
 * validateReranker() uses to check a config on save. Throws the raw
 * HTTP/provider error.
 */
export async function rerank(
  provider: string,
  credentials: Record<string, any>,
  config: Record<string, any>,
  query: string,
  documents: string[],
  options: RerankOptions = {},
): Promise<RerankResult[]> {
  if (!isRerankProvider(provider)) {
    throw new UnsupportedRerankProviderError(provider);
  }

  if (!config?.model) {
    throw new Error('config.model is required');
  }

  const spec = PROVIDER_SPECS[provider];

  const baseUrl = (config.baseUrl || spec.defaultBaseUrl || '').replace(
    /\/+$/,
    '',
  );
  if (!baseUrl) {
    throw new Error(
      `baseUrl is required for the '${provider}' rerank provider`,
    );
  }

  // Refuses private addresses when ALLOW_PRIVATE_ADDRESSES is off - runs on
  // save (validateReranker) and before every use. The providers' own
  // defaults are public, so only a configured baseUrl is checked.
  await checkModelAddress(config.baseUrl);

  const apiKey = credentials?.apiKey;
  if (spec.requiresAuth && !apiKey) {
    throw new Error(
      `An API key is required for the '${provider}' rerank provider`,
    );
  }

  const body: Record<string, any> = {
    model: config.model,
    query,
    documents,
  };
  if (options.topN !== undefined) {
    body[spec.topKey] = options.topN;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }

  const response = await fetch(`${baseUrl}${spec.path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: options.signal,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(
      `Rerank request to '${provider}' failed: ${response.status} ${response.statusText}${
        detail ? ` - ${detail}` : ''
      }`,
    );
  }

  const data = await response.json();
  const rawResults = data?.[spec.resultsKey];
  if (!Array.isArray(rawResults)) {
    throw new Error(
      `Rerank response from '${provider}' had no '${spec.resultsKey}' array`,
    );
  }

  return rawResults.map((result: any) => ({
    index: result.index,
    relevanceScore: result.relevance_score ?? result.relevanceScore,
  }));
}

// How long save-time validation waits for the provider. Generous because a
// self-hosted Infinity may have to load the model into memory first.
export const RERANK_VALIDATION_TIMEOUT_MS = 30_000;

// Tighter cap for reranking on the synchronous search path - a slow reranker
// must not stall a search. On timeout the caller falls back to fusion order.
export const RERANK_SEARCH_TIMEOUT_MS = 15_000;

/**
 * Save-time validation, the reranker counterpart of validateChatModel():
 * sends one tiny rerank request so a wrong API key, an unknown model or an
 * unreachable base URL fails on save rather than the first time the config
 * is used. Throws the raw HTTP/provider error.
 */
export async function validateReranker(
  provider: string,
  credentials: Record<string, any>,
  config: Record<string, any>,
): Promise<void> {
  await rerank(
    provider,
    credentials,
    config,
    'ping',
    ['the quick brown fox', 'lorem ipsum dolor sit amet'],
    { topN: 1, signal: AbortSignal.timeout(RERANK_VALIDATION_TIMEOUT_MS) },
  );
}
