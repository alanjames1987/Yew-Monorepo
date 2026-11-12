// Wire-protocol types for this service. Mirrored in the backend's own
// docs/DTOs by hand - no shared package, per the "no cross-project
// imports" rule for this codebase. See the architecture comments on
// Trello card uiO3yWuw for the full design history.

export interface AgentConfigPayload {
  id: string;
  provider: string;
  credentials: Record<string, any>;
  config: Record<string, any>;
  prompt: string | null;
  maxSteps: number;
}

export interface AgentBootstrapRequest {
  version: 1;
  requestId: string;
  cookie: string;
  agentConfig: AgentConfigPayload;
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
}

export interface AgentStreamEventBase {
  requestId: string;
  timestamp: string; // ISO 8601
}

export interface AgentStatusEvent extends AgentStreamEventBase {
  type: "status";
  step: number; // 1-indexed
  message: string;
}

export type AgentCompletionOutcome =
  "answered" | "max_steps_exceeded" | "error";

export interface AgentCompletionEvent extends AgentStreamEventBase {
  type: "completion";
  outcome: AgentCompletionOutcome;
  answer: string;
  stepsUsed: number;
  errorDetail?: string;
}

export type AgentStreamEvent = AgentStatusEvent | AgentCompletionEvent;
