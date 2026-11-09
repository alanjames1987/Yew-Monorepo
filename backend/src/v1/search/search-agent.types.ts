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
  source: 'api' | 'cli';
  inIds?: string[];
  ninIds?: string[];
  inUserIntegrationIds?: string[];
  ninUserIntegrationIds?: string[];
  embeddingConfigId?: string;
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
  | 'answered'
  | 'max_steps_exceeded'
  | 'error';

export interface AgentCompletionEvent extends AgentStreamEventBase {
  type: 'completion';
  outcome: AgentCompletionOutcome;
  answer: string;
  stepsUsed: number;
  errorDetail?: string;
}

export type AgentStreamEvent = AgentStatusEvent | AgentCompletionEvent;
