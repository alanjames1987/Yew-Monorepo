// Wire-protocol types for this service. Mirrored in the backend's own
// docs/DTOs by hand - no shared package, per the "no cross-project
// imports" rule for this codebase. See the architecture comments on
// Trello card uiO3yWuw for the full design history.

// A model provider's secrets. Only apiKey is read today.
export interface ProviderCredentials {
  apiKey?: string | null;
  [key: string]: unknown;
}

// A model provider's settings. Only model and baseUrl are read today.
export interface ProviderConfig {
  model?: string;
  baseUrl?: string | null;
  [key: string]: unknown;
}

export interface AgentConfigPayload {
  id: string;
  provider: string;
  credentials: ProviderCredentials;
  config: ProviderConfig;
  prompt: string | null;
  maxSteps: number;
}

// A resolved citation_config (cross-encoder for source attribution). The
// agent has no DB, so the backend resolves this (with apiKey) and passes it
// in - same pattern as agentConfig. When present, the agent scores the
// sources it retrieved against its final answer and emits those clearing
// minConfidence on the completion event.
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
  // caller; empty/absent for a session caller. When calling back into the MCP
  // server the agent replays whichever of cookie/authorization is non-empty.
  authorization?: string;
  agentConfig: AgentConfigPayload;
  citationConfig?: CitationConfigPayload;
  query: string;
  source: "api" | "cli";

  // Content-id scope filters - part of the wire contract, but NOT YET
  // actually applied by agent-loop.ts to any tool call (tracked as
  // follow-up work, not blocking this version).
  inIds?: string[];
  ninIds?: string[];

  // Unlike inIds/ninIds above, these ARE wired: agent-loop.ts injects
  // them (plus embeddingConfigId) into every `search` tool call the
  // agent makes, so a caller-chosen integration scope (or embedding
  // config) is a hard constraint on the run, not something the LLM can
  // forget or override.
  inUserIntegrationIds?: string[];
  ninUserIntegrationIds?: string[];
  embeddingConfigId?: string;

  // The user search this run answers (qpjOXRxe). Sent on every MCP call as
  // the PARENT_SEARCH_QUERY_ID_HEADER header so the backend records each
  // search the agent makes as a child of it. Absent for CLI runs.
  parentSearchQueryId?: string;

  // The organization the search runs in. Sent on every MCP call as the
  // organizationId query parameter, so a run on the browser's cookie stays
  // in that organization. An API key or OAuth token is already tied to one.
  organizationId?: string;
}

export interface AgentStreamEventBase {
  requestId: string;
  timestamp: string; // ISO 8601
}

// Replaces a single flattened "status" event (which used to bake a
// tool's name and full JSON args into one opaque string) with three
// distinct types, so the frontend can render each one differently
// without parsing text back apart. A tool call always emits an
// "action" (describeAction()'s short human phrase) immediately
// followed by a "query" (the real tool name + full args, meant for a
// collapsed-by-default detail view) - everything else the loop reports
// progress-wise is a "thought".
export interface AgentThoughtEvent extends AgentStreamEventBase {
  type: "thought";
  step: number; // 1-indexed; 0 for pre-loop scripted steps
  thought: string;
}

export interface AgentActionEvent extends AgentStreamEventBase {
  type: "action";
  step: number;
  action: string;
}

export interface AgentQueryEvent extends AgentStreamEventBase {
  type: "query";
  step: number;
  // { [mcpToolName]: argsPassedToIt } - exactly one key.
  query: Record<string, unknown>;
}

export type AgentCompletionOutcome =
  "answered" | "max_steps_exceeded" | "error";

// A source the agent retrieved (via its search tool calls) that scored at or
// above the citation config's minConfidence against the final answer. Same
// shape as the summary endpoint's CitedSource so the frontend renders both
// identically. Empty unless the run answered AND a citationConfig was given.
export interface CitedSource {
  id: string;
  integrationDomain: string;
  title: string | null;
  url: string | null;
  snippet: string;
  score: number;
}

// Unchanged except for `sources` - still outcome/stepsUsed/errorDetail
// alongside the answer.
export interface AgentCompletionEvent extends AgentStreamEventBase {
  type: "completion";
  outcome: AgentCompletionOutcome;
  answer: string;
  stepsUsed: number;
  sources: CitedSource[];
  errorDetail?: string;
}

export type AgentStreamEvent =
  AgentThoughtEvent | AgentActionEvent | AgentQueryEvent | AgentCompletionEvent;
