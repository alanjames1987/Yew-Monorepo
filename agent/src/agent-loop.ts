import {
  SystemMessage,
  HumanMessage,
  ToolMessage,
} from "@langchain/core/messages";
import { BaseMessage } from "@langchain/core/messages";

import { buildChatModel, FunctionTool } from "./llm/build-chat-model";
import type { McpTool } from "./mcp-client";
import { describeAction } from "./describe-action";
import { McpClient } from "./mcp-client";
import { Watchdog } from "./watchdog";
import {
  AgentBootstrapRequest,
  AgentStreamEvent,
  AgentCompletionOutcome,
  CitationConfigPayload,
  CitedSource,
} from "./types";
import { rerank, RERANK_TIMEOUT_MS } from "./rerank";

// A source the agent pulled from a `search` tool result, accumulated across
// all search steps so it can be scored for citation against the final answer.
interface RetrievedSource {
  id: string;
  integrationDomain: string;
  title: string | null;
  url: string | null;
  snippet: string;
}

// Post-hoc citation: score each retrieved source's snippet against the agent's
// final ANSWER with a cross-encoder and keep those at/above minConfidence.
// Same approach as the summary endpoint's scoreCitations - model-agnostic,
// doesn't rely on the agent model citing anything. Throws on reranker failure;
// the caller treats that as "no sources", never an agent failure.
async function scoreCitations(
  answer: string,
  sources: RetrievedSource[],
  citationConfig: CitationConfigPayload,
): Promise<CitedSource[]> {
  if (!answer.trim() || sources.length === 0) {
    return [];
  }

  const documents = sources.map((s) => s.snippet || s.title || "");
  const results = await rerank(
    citationConfig.provider,
    { apiKey: citationConfig.apiKey },
    { model: citationConfig.model, baseUrl: citationConfig.baseUrl },
    answer,
    documents,
    { signal: AbortSignal.timeout(RERANK_TIMEOUT_MS) },
  );

  return results
    .filter((result) => result.relevanceScore >= citationConfig.minConfidence)
    .sort((a, b) => b.relevanceScore - a.relevanceScore)
    .map((result): CitedSource | null => {
      const source = sources[result.index];
      if (!source) return null;
      return {
        id: source.id,
        integrationDomain: source.integrationDomain,
        title: source.title,
        url: source.url,
        snippet: source.snippet,
        score: result.relevanceScore,
      };
    })
    .filter((source): source is CitedSource => source !== null);
}

const DEFAULT_SYSTEM_PROMPT =
  "You are an assistant answering questions about the user's own indexed " +
  "data (email, calendar, crawled documents, files) via search tools. Use " +
  "the available tools to find real information before answering - never " +
  "guess or make up an answer. When you have enough information, answer " +
  "the user's question directly and concisely. Do not call a tool again " +
  "once you can already answer.";

const GENERIC_ERROR_ANSWER =
  "Something went wrong while answering your question.";
const MAX_STEPS_ANSWER = "Agent has hit its max step without answer.";

export interface RunAgentOptions {
  mcpServerUrl: string;
  watchdogTimeoutMs: number;
  onEvent: (event: AgentStreamEvent) => void;
}

function nowIso(): string {
  return new Date().toISOString();
}

// Most providers return a plain string. Claude's 5.5 generation (Haiku
// 5.5, Sonnet 5.5, Opus 5.5, Fable) has adaptive thinking that can't be
// turned off, so their content comes back as an array of typed blocks
// ("thinking"/"redacted_thinking" plus "text") instead - LangChain
// preserves that shape rather than collapsing it, since the thinking
// blocks (signature included) need to round-trip on follow-up turns.
// Only the text blocks are meant for the user; thinking blocks are for
// the model's own continuity, not display, and their "thinking" field
// is empty by default anyway (see Anthropic's thinking_display option).
function extractAnswerText(content: unknown): string {
  if (typeof content === "string") return content;

  if (Array.isArray(content)) {
    const text = content
      .filter(
        (block): block is { type: "text"; text: string } =>
          block?.type === "text" && typeof block.text === "string",
      )
      .map((block) => block.text)
      .join("");
    if (text) return text;
  }

  return JSON.stringify(content);
}

// Converts MCP's tools/list (JSON Schema inputSchema) directly into the
// provider-agnostic function-calling shape LangChain's bindTools()
// accepts, without reconstructing a Zod schema - MCP already gives us
// JSON Schema, there's nothing to gain by round-tripping it.
//
// MCP's own spec (SEP-986) allows dots and slashes in tool names for
// namespacing (e.g. "userIntegration.readOne"), but Anthropic's tool
// name validation is stricter than the protocol it created -
// ^[a-zA-Z0-9_-]{1,128}$ only, no dots or slashes. Every tool name is
// sanitized to a provider-safe form here and mapped back to the real
// MCP name before the tool is actually called - the MCP server itself
// stays spec-conformant and unaware of this. See Trello card JIULhIyj.
function toLangchainTools(mcpTools: McpTool[]): {
  tools: FunctionTool[];
  nameMap: Map<string, string>;
} {
  const nameMap = new Map<string, string>();
  const tools = mcpTools.map((tool) => {
    const safeName = tool.name.replace(/[^a-zA-Z0-9_-]/g, "_");
    nameMap.set(safeName, tool.name);
    return {
      type: "function" as const,
      function: {
        name: safeName,
        description: tool.description ?? "",
        parameters: tool.inputSchema ?? { type: "object", properties: {} },
      },
    };
  });
  return { tools, nameMap };
}

// The MCP endpoint, in the organization the search runs in
export function withOrganization(
  mcpServerUrl: string,
  organizationId?: string,
): string {
  if (!organizationId) {
    return mcpServerUrl;
  }
  const url = new URL(mcpServerUrl);
  url.searchParams.set("organizationId", organizationId);
  return url.toString();
}

export async function runAgent(
  request: AgentBootstrapRequest,
  options: RunAgentOptions,
): Promise<void> {
  const {
    requestId,
    agentConfig,
    citationConfig,
    cookie,
    authorization,
    query,
    embeddingConfigId,
    inUserIntegrationIds,
    ninUserIntegrationIds,
    parentSearchQueryId,
  } = request;
  const { onEvent, mcpServerUrl, watchdogTimeoutMs } = options;
  const watchdog = new Watchdog(watchdogTimeoutMs);
  const mcp = new McpClient(
    withOrganization(mcpServerUrl, request.organizationId),
    cookie,
    authorization,
    parentSearchQueryId,
  );

  let step = 0;

  // Every distinct source the agent retrieves via `search` tool calls, deduped
  // by content id across steps - the citation candidate set (see scoreCitations).
  const retrievedSources = new Map<string, RetrievedSource>();

  const emitThought = (thought: string): void => {
    watchdog.reset();
    onEvent({ type: "thought", requestId, timestamp: nowIso(), step, thought });
  };

  // A tool call always emits its action (short human phrase) and query
  // (real tool name + full args) as an immediate pair, in that order.
  const emitToolCall = (
    toolName: string,
    args: Record<string, unknown>,
  ): void => {
    watchdog.reset();
    onEvent({
      type: "action",
      requestId,
      timestamp: nowIso(),
      step,
      action: describeAction(toolName, args),
    });
    onEvent({
      type: "query",
      requestId,
      timestamp: nowIso(),
      step,
      query: { [toolName]: args },
    });
  };

  const emitCompletion = (
    outcome: AgentCompletionOutcome,
    answer: string,
    sources: CitedSource[] = [],
    errorDetail?: string,
  ): void => {
    onEvent({
      type: "completion",
      requestId,
      timestamp: nowIso(),
      outcome,
      answer,
      stepsUsed: step,
      sources,
      ...(errorDetail ? { errorDetail } : {}),
    });
  };

  try {
    await watchdog.race(mcp.connect());

    // Scripted, host-decided pre-fetch - not the LLM's choice, doesn't
    // cost any of maxSteps. Used for logging identity only; never trust
    // a passed userId field for this. Deliberately emits no thought: this
    // and the tool-listing below are bootstrapping the user never finds
    // useful, so the first thought the user sees is the step-1 line below
    // (Trello hcCGIva9).
    const user = await watchdog.race(mcp.getAuthenticatedUser());
    console.log(
      JSON.stringify({
        msg: "agent.run.started",
        requestId,
        userId: user.userId,
        source: request.source,
      }),
    );

    const mcpTools = await watchdog.race(mcp.listTools());
    const { tools: langchainTools, nameMap } = toLangchainTools(mcpTools);

    const model = await buildChatModel(
      agentConfig.provider,
      agentConfig.credentials,
      agentConfig.config,
    );
    const modelWithTools = model.bindTools(langchainTools);

    const messages: BaseMessage[] = [
      new SystemMessage(agentConfig.prompt || DEFAULT_SYSTEM_PROMPT),
      new HumanMessage(query),
    ];

    for (step = 1; step <= agentConfig.maxSteps; step++) {
      emitThought(`Thinking (step ${step} of ${agentConfig.maxSteps})...`);

      const response = await watchdog.race(
        modelWithTools.invoke(messages, { signal: watchdog.signal }),
      );
      messages.push(response);

      const toolCalls = response.tool_calls ?? [];

      if (toolCalls.length === 0) {
        const answer = extractAnswerText(response.content);

        // Best-effort citation: score the retrieved sources against the answer.
        // A citation failure must never turn an answered run into an error.
        let sources: CitedSource[] = [];
        if (citationConfig) {
          try {
            sources = await scoreCitations(
              answer,
              Array.from(retrievedSources.values()),
              citationConfig,
            );
          } catch (citationError) {
            console.log(
              JSON.stringify({
                msg: "agent.citation.failed",
                requestId,
                error:
                  citationError instanceof Error
                    ? citationError.message
                    : String(citationError),
              }),
            );
          }
        }

        emitCompletion("answered", answer, sources);
        return;
      }

      for (const call of toolCalls) {
        // The model only ever sees the sanitized name from
        // toLangchainTools() - map back to the real MCP tool name
        // before calling it.
        const realName = nameMap.get(call.name) ?? call.name;

        // Forced in, not left to the model - the caller's configured
        // embeddingConfigId and integration scope are constraints on
        // every search this run does, not suggestions the LLM can
        // forget or override.
        const args =
          realName === "search"
            ? {
                ...call.args,
                ...(embeddingConfigId ? { embeddingConfigId } : {}),
                ...(inUserIntegrationIds ? { inUserIntegrationIds } : {}),
                ...(ninUserIntegrationIds ? { ninUserIntegrationIds } : {}),
              }
            : call.args;

        emitToolCall(realName, args);
        let resultText: string;
        try {
          const result = await watchdog.race(mcp.callTool(realName, args));
          resultText =
            typeof result === "string" ? result : JSON.stringify(result);

          // Collect the sources this search surfaced (deduped by content id)
          // so they can be scored for citation against the final answer.
          if (realName === "search" && result && typeof result === "object") {
            const items = (
              result as {
                items?: Array<{
                  userIntegrationContentId?: unknown;
                  integrationDomain?: string;
                  title?: string | null;
                  source?: string | null;
                  snippet?: string;
                }>;
              }
            ).items;
            if (Array.isArray(items)) {
              for (const item of items) {
                const id = item?.userIntegrationContentId;
                if (typeof id === "string" && !retrievedSources.has(id)) {
                  retrievedSources.set(id, {
                    id,
                    integrationDomain: item.integrationDomain ?? "",
                    title: item.title ?? null,
                    url: item.source ?? null,
                    snippet: item.snippet ?? "",
                  });
                }
              }
            }
          }
        } catch (toolError) {
          resultText = `Tool call failed: ${
            toolError instanceof Error ? toolError.message : String(toolError)
          }`;
        }
        messages.push(
          new ToolMessage({
            tool_call_id: call.id ?? call.name,
            content: resultText,
          }),
        );
      }
    }

    // Loop exhausted without a final answer. Intentionally not a forced
    // best-effort final call - users configure their own maxSteps and
    // can raise it themselves if they want deeper runs.
    emitCompletion("max_steps_exceeded", MAX_STEPS_ANSWER);
  } catch (error) {
    const stalled = watchdog.didStall;
    const detail = error instanceof Error ? error.message : String(error);
    emitCompletion(
      "error",
      GENERIC_ERROR_ANSWER,
      [],
      stalled ? `watchdog stalled: ${detail}` : detail,
    );
  } finally {
    watchdog.dispose();
    await mcp.close().catch(() => undefined);
  }
}
