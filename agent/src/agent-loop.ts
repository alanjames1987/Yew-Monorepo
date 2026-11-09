import {
  SystemMessage,
  HumanMessage,
  ToolMessage,
} from "@langchain/core/messages";
import { BaseMessage } from "@langchain/core/messages";

import { buildChatModel } from "./llm/build-chat-model";
import { McpClient } from "./mcp-client";
import { Watchdog } from "./watchdog";
import {
  AgentBootstrapRequest,
  AgentStreamEvent,
  AgentCompletionOutcome,
} from "./types";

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

// Converts MCP's tools/list (JSON Schema inputSchema) directly into the
// provider-agnostic function-calling shape LangChain's bindTools()
// accepts, without reconstructing a Zod schema - MCP already gives us
// JSON Schema, there's nothing to gain by round-tripping it.
function toLangchainTools(
  mcpTools: Array<{ name: string; description?: string; inputSchema: any }>,
) {
  return mcpTools.map((tool) => ({
    type: "function" as const,
    function: {
      name: tool.name,
      description: tool.description ?? "",
      parameters: tool.inputSchema ?? { type: "object", properties: {} },
    },
  }));
}

export async function runAgent(
  request: AgentBootstrapRequest,
  options: RunAgentOptions,
): Promise<void> {
  const { requestId, agentConfig, cookie, query, embeddingConfigId } = request;
  const { onEvent, mcpServerUrl, watchdogTimeoutMs } = options;
  const watchdog = new Watchdog(watchdogTimeoutMs);
  const mcp = new McpClient(mcpServerUrl, cookie);

  let step = 0;

  const emitStatus = (message: string): void => {
    watchdog.reset();
    onEvent({ type: "status", requestId, timestamp: nowIso(), step, message });
  };

  const emitCompletion = (
    outcome: AgentCompletionOutcome,
    answer: string,
    errorDetail?: string,
  ): void => {
    onEvent({
      type: "completion",
      requestId,
      timestamp: nowIso(),
      outcome,
      answer,
      stepsUsed: step,
      ...(errorDetail ? { errorDetail } : {}),
    });
  };

  try {
    await watchdog.race(mcp.connect());

    // Scripted, host-decided pre-fetch - not the LLM's choice, doesn't
    // cost any of maxSteps. Used for logging identity only; never trust
    // a passed userId field for this.
    emitStatus("Checking who this run is for...");
    const user = await watchdog.race(mcp.getAuthenticatedUser());
    // eslint-disable-next-line no-console
    console.log(
      JSON.stringify({
        msg: "agent.run.started",
        requestId,
        userId: user.userId,
        source: request.source,
      }),
    );

    emitStatus("Looking at what tools are available...");
    const mcpTools = await watchdog.race(mcp.listTools());
    const langchainTools = toLangchainTools(mcpTools);

    const model = await buildChatModel(
      agentConfig.provider,
      agentConfig.credentials,
      agentConfig.config,
    );
    const modelWithTools = (model as any).bindTools(langchainTools);

    const messages: BaseMessage[] = [
      new SystemMessage(agentConfig.prompt || DEFAULT_SYSTEM_PROMPT),
      new HumanMessage(query),
    ];

    for (step = 1; step <= agentConfig.maxSteps; step++) {
      emitStatus(`Thinking (step ${step} of ${agentConfig.maxSteps})...`);

      const response: any = await watchdog.race(
        modelWithTools.invoke(messages, { signal: watchdog.signal }),
      );
      messages.push(response);

      const toolCalls: Array<{ name: string; args: any; id?: string }> =
        response.tool_calls ?? [];

      if (toolCalls.length === 0) {
        const answer =
          typeof response.content === "string"
            ? response.content
            : JSON.stringify(response.content);
        emitCompletion("answered", answer);
        return;
      }

      for (const call of toolCalls) {
        // Forced in, not left to the model - the caller's configured
        // embeddingConfigId is a constraint on every search this run
        // does, not a suggestion the LLM can forget or override.
        const args =
          call.name === "search" && embeddingConfigId
            ? { ...call.args, embeddingConfigId }
            : call.args;

        emitStatus(`Performing ${call.name} with ${JSON.stringify(args)}...`);
        let resultText: string;
        try {
          const result = await watchdog.race(mcp.callTool(call.name, args));
          resultText =
            typeof result === "string" ? result : JSON.stringify(result);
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
      stalled ? `watchdog stalled: ${detail}` : detail,
    );
  } finally {
    watchdog.dispose();
    await mcp.close().catch(() => undefined);
  }
}
