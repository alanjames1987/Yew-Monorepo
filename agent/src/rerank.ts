// Cohere-compatible /rerank cross-encoder call. Deliberately duplicated from
// the backend's src/common/llm/build-reranker.ts, not imported - the agent
// project shares no code with the backend (same rule as types.ts). The agent
// uses this to score the sources it retrieved against its final answer for
// citation, so it needs the call locally (it has no DB and reaches Canknowpy only
// via MCP, but a direct HTTP rerank to a user-configured endpoint is fine).
// Keep in sync by hand with build-reranker.ts if the wire shape changes.

import { checkModelAddress } from "./llm/check-model-address";
import type { ProviderConfig, ProviderCredentials } from "./types";

export class UnsupportedRerankProviderError extends Error {
  constructor(public provider: string) {
    super(`Unsupported rerank provider '${provider}'`);
    this.name = "reranker.unsupportedProvider";
  }
}

export const RERANK_PROVIDERS = [
  "infinity",
  "cohere",
  "jina",
  "voyage",
] as const;

export type RerankProvider = (typeof RERANK_PROVIDERS)[number];

interface ProviderSpec {
  defaultBaseUrl: string | null;
  path: string;
  topKey: "top_n" | "top_k";
  resultsKey: "results" | "data";
  requiresAuth: boolean;
}

const PROVIDER_SPECS: Record<RerankProvider, ProviderSpec> = {
  infinity: {
    defaultBaseUrl: null,
    path: "/rerank",
    topKey: "top_n",
    resultsKey: "results",
    requiresAuth: false,
  },
  cohere: {
    defaultBaseUrl: "https://api.cohere.com",
    path: "/v2/rerank",
    topKey: "top_n",
    resultsKey: "results",
    requiresAuth: true,
  },
  jina: {
    defaultBaseUrl: "https://api.jina.ai",
    path: "/v1/rerank",
    topKey: "top_n",
    resultsKey: "results",
    requiresAuth: true,
  },
  voyage: {
    defaultBaseUrl: "https://api.voyageai.com",
    path: "/v1/rerank",
    topKey: "top_k",
    resultsKey: "data",
    requiresAuth: true,
  },
};

export interface RerankResult {
  index: number;
  relevanceScore: number;
}

export interface RerankOptions {
  topN?: number;
  signal?: AbortSignal;
}

// Tighter cap than save-time validation - citation scoring runs on the
// agent's completion path and must not hang a run on a slow reranker.
export const RERANK_TIMEOUT_MS = 15_000;

function isRerankProvider(provider: string): provider is RerankProvider {
  return (RERANK_PROVIDERS as readonly string[]).includes(provider);
}

export async function rerank(
  provider: string,
  credentials: ProviderCredentials,
  config: ProviderConfig,
  query: string,
  documents: string[],
  options: RerankOptions = {},
): Promise<RerankResult[]> {
  if (!isRerankProvider(provider)) {
    throw new UnsupportedRerankProviderError(provider);
  }

  if (!config?.model) {
    throw new Error("config.model is required");
  }

  const spec = PROVIDER_SPECS[provider];

  const baseUrl = (config.baseUrl || spec.defaultBaseUrl || "").replace(
    /\/+$/,
    "",
  );
  if (!baseUrl) {
    throw new Error(
      `baseUrl is required for the '${provider}' rerank provider`,
    );
  }

  // Refuses private addresses when ALLOW_PRIVATE_ADDRESSES is off. The
  // providers' own defaults are public, so only a configured baseUrl is
  // checked.
  await checkModelAddress(config.baseUrl);

  const apiKey = credentials?.apiKey;
  if (spec.requiresAuth && !apiKey) {
    throw new Error(
      `An API key is required for the '${provider}' rerank provider`,
    );
  }

  const body: Record<string, string | string[] | number | undefined> = {
    model: config.model,
    query,
    documents,
  };
  if (options.topN !== undefined) {
    body[spec.topKey] = options.topN;
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) {
    headers["Authorization"] = `Bearer ${apiKey}`;
  }

  const response = await fetch(`${baseUrl}${spec.path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: options.signal,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `Rerank request to '${provider}' failed: ${response.status} ${response.statusText}${
        detail ? ` - ${detail}` : ""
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

  // Providers name the score relevance_score or relevanceScore
  type RawResult = {
    index: number;
    relevance_score?: number;
    relevanceScore?: number;
  };
  return (rawResults as RawResult[]).map((result) => ({
    index: result.index,
    relevanceScore: result.relevance_score ?? result.relevanceScore,
  }));
}
