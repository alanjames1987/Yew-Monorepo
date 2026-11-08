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

  // Scope filters, optional - threaded through to the agent's own MCP
  // `search` tool calls verbatim when present. Same filters the
  // frontend's search/agent request accepts (minus sort/pagination/
  // engine-mechanics params, which don't apply to an agent that decides
  // its own search strategy).
  inIds?: string[];
  ninIds?: string[];
  inUserIntegrationIds?: string[];
  ninUserIntegrationIds?: string[];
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
