// Wire-protocol types for the internal agent service (its own
// process/container at agent/, reached only from searchAgent() below -
// never directly by the frontend). Deliberately duplicated from
// agent/src/types.ts, not imported - the agent project must not share
// code with the backend or vice versa; this documents the same contract
// from the backend's side. Keep both copies in sync by hand if the
// protocol ever changes. See Trello card uiO3yWuw for the full design
// history.

export interface AgentConfigPayload {
  id: string;
  provider: string;
  credentials: Record<string, unknown>;
  config: Record<string, unknown>;
  prompt: string | null;
  maxSteps: number;
}

// Resolved citation_config threaded to the agent (which has no DB). Mirror of
// agent/src/types.ts CitationConfigPayload.
export interface CitationConfigPayload {
  provider: string;
  model: string;
  baseUrl: string | null;
  apiKey: string | null;
  minConfidence: number;
}

export interface AgentBootstrapRequest {
  version: 1;
  requestId: string;
  cookie: string;
  // Full `Authorization` header value (e.g. `Bearer <apiKey>`) for an API-key
  // caller; empty/absent for a session caller. The agent replays whichever of
  // cookie/authorization is non-empty when calling back into MCP.
  authorization?: string;
  agentConfig: AgentConfigPayload;
  citationConfig?: CitationConfigPayload;
  query: string;
  source: 'api' | 'cli';
  inIds?: string[];
  ninIds?: string[];
  inUserIntegrationIds?: string[];
  ninUserIntegrationIds?: string[];
  embeddingConfigId?: string;
  // The user search this run answers (qpjOXRxe). The agent sends it on every
  // MCP call as the x-canknowpy-parent-search-query-id header, so each search the
  // agent makes is recorded as a child of this one.
  parentSearchQueryId?: string;
  // The organization the search runs in (Trello ejNdM3Ei): the agent sends
  // it on every MCP call, so a run on the browser's cookie stays there
  organizationId?: string;
}

export interface AgentStreamEventBase {
  requestId: string;
  timestamp: string;
}

export interface AgentStatusEvent extends AgentStreamEventBase {
  type: 'status';
  step: number;
  message: string;
}

export type AgentCompletionOutcome =
  'answered' | 'max_steps_exceeded' | 'error';

// Mirror of agent/src/types.ts CitedSource - the agent emits these on its
// completion event, same shape as the rag endpoint's CitedSource.
export interface CitedSource {
  id: string;
  integrationDomain: string;
  title: string | null;
  url: string | null;
  snippet: string;
  score: number;
}

export interface AgentCompletionEvent extends AgentStreamEventBase {
  type: 'completion';
  outcome: AgentCompletionOutcome;
  answer: string;
  stepsUsed: number;
  sources: CitedSource[];
  errorDetail?: string;
}

export type AgentStreamEvent = AgentStatusEvent | AgentCompletionEvent;
