import { Injectable } from '@nestjs/common';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { AGENT_SERVICE_URL } from '../../common/config/secrets';

import { AgentConfigService } from '../agent-config/agent-config.service';
import { CitationConfigService } from '../citation-config/citation-config.service';

import { AgentBootstrapRequest } from './search-agent.types';
import {
  Caller,
  callerLabel,
  organizationFor,
} from '../../common/permission/caller';

export interface SearchAgentInput {
  caller: Caller;
  requestId: string;
  cookie: string;
  // The full `Authorization` header value (e.g. `Bearer <apiKey>`) when the
  // request was API-key authenticated; empty for a session/cookie caller. The
  // agent replays whichever of cookie/authorization is non-empty.
  authorization: string;
  agentConfigId: string;
  q: string;
  inIds?: string[];
  ninIds?: string[];
  inUserIntegrationIds?: string[];
  ninUserIntegrationIds?: string[];
  embeddingConfigId?: string;
  // Optional reranker. Accepted but NOT yet applied - threaded through for
  // the later rerank-integration step.
  rerankConfigId?: string;
  // Optional citation config. When set, the backend resolves it (with
  // credentials - the agent has no DB) and passes it to the agent, which
  // scores its retrieved sources against the answer and emits them.
  citationConfigId?: string;
  // The user search this run answers; the agent's own MCP searches are
  // recorded as its children (qpjOXRxe).
  parentSearchQueryId?: string;
}

// Backend-side fallback only - a crude backstop for the one case the
// agent's own self-resetting watchdog can't cover: the agent process
// dying outright (OOM, container crash) before it can emit its own
// error completion. The agent's watchdog is the real mechanism; this is
// just here for "the thing that was supposed to tell me it died, died."
// See Trello card uiO3yWuw for the full design history.
export const AGENT_SERVICE_FALLBACK_TIMEOUT_MS = 300_000;

@Injectable()
export class SearchAgentService {
  constructor(
    private readonly agentConfigService: AgentConfigService,
    private readonly citationConfigService: CitationConfigService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  // Resolves the full agent_config (with credentials - the agent has no
  // DB access of its own) and opens the SSE connection to the agent
  // service, forwarding the user's real cookie. Returns the raw
  // Response so the controller can pipe its body straight through to
  // the caller - this backend never interprets the stream, only relays
  // it. The frontend never talks to the agent service directly.
  async run(input: SearchAgentInput): Promise<Response> {
    const context = {
      module: 'SearchAgentService',
      method: 'run',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(input.caller),
      agentConfigId: input.agentConfigId,
    };

    const agentConfig =
      await this.agentConfigService.readOneWithCredentialsForUser(
        input.caller,
        input.agentConfigId,
      );

    // Resolve the citation config (with credentials) so the agent - which has
    // no DB access - can score its retrieved sources against the answer.
    // Optional: omitted => the agent emits no sources.
    const citationConfig = input.citationConfigId
      ? await this.citationConfigService.readOneWithCredentialsForUser(
          input.caller,
          input.citationConfigId,
        )
      : null;

    const body: AgentBootstrapRequest = {
      version: 1,
      requestId: input.requestId,
      cookie: input.cookie,
      authorization: input.authorization,
      agentConfig: {
        id: agentConfig.id,
        provider: agentConfig.provider,
        // Keep the wire contract (AgentConfigPayload) unchanged by
        // reconstructing the credentials/config objects from the flat
        // columns. apiKey is present here - this read includes credentials.
        credentials: agentConfig.apiKey ? { apiKey: agentConfig.apiKey } : {},
        config: {
          model: agentConfig.model,
          baseUrl: agentConfig.baseUrl ?? undefined,
        },
        prompt: agentConfig.prompt,
        maxSteps: agentConfig.maxSteps,
      },
      ...(citationConfig
        ? {
            citationConfig: {
              provider: citationConfig.provider,
              model: citationConfig.model,
              baseUrl: citationConfig.baseUrl ?? null,
              apiKey: citationConfig.apiKey ?? null,
              minConfidence: citationConfig.minConfidence,
            },
          }
        : {}),
      query: input.q,
      source: 'api',
      inIds: input.inIds,
      ninIds: input.ninIds,
      inUserIntegrationIds: input.inUserIntegrationIds,
      ninUserIntegrationIds: input.ninUserIntegrationIds,
      embeddingConfigId: input.embeddingConfigId,
      parentSearchQueryId: input.parentSearchQueryId,
      organizationId: organizationFor(input.caller),
    };

    this.logger.logWithContext(
      `Calling agent service for request ${input.requestId}`,
      context,
    );

    const response = await fetch(`${AGENT_SERVICE_URL}/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(AGENT_SERVICE_FALLBACK_TIMEOUT_MS),
    });

    return response;
  }
}
