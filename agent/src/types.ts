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

  // Scope filters - part of the wire contract, but NOT YET actually
  // applied by agent-loop.ts to any tool call (tracked as follow-up
  // work, not blocking the first minimal end-to-end version).
  inIds?: string[];
  ninIds?: string[];
  inUserIntegrationIds?: string[];
  ninUserIntegrationIds?: string[];

  // Unlike the filters above, this ONE is actually wired: agent-loop.ts
  // injects it into every `search` tool call the agent makes, so the
  // agent can do vector/kNN search when the caller has an embedding
  // config configured.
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
