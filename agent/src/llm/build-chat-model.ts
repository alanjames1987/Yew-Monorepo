// Deliberately duplicated from backend/src/common/llm/build-chat-model.ts,
// not imported - the agent is a fully separate project and must not share
// code with the backend or any other project in this monorepo. All
// cross-service communication happens over the network (MCP, the
// bootstrap HTTP request, SSE), never through shared code. Keep this in
// sync with the backend's copy manually if the provider routing ever
// changes on either side.

import type { AIMessage, BaseMessage } from "@langchain/core/messages";
import type { ProviderConfig, ProviderCredentials } from "../types";
import {
  checkModelAddress,
  OLLAMA_DEFAULT_BASE_URL,
} from "./check-model-address";

// A tool in the provider-agnostic function-calling shape bindTools() takes
export interface FunctionTool {
  type: "function";
  function: {
    name: string;
    description: string;
    // The tool's JSON Schema, as MCP lists it
    parameters: Record<string, unknown>;
  };
}

// What the agent loop needs from a chat model: bind tools, then invoke
export interface ToolCallingModel {
  bindTools(tools: FunctionTool[]): {
    invoke(
      messages: BaseMessage[],
      options?: { signal?: AbortSignal },
    ): Promise<AIMessage>;
  };
}

// Every provider's chat model has bindTools() and invoke() with these
// shapes; see above for why TypeScript can't see that for itself.
function asToolCallingModel(model: object): ToolCallingModel {
  return model as ToolCallingModel;
}

export class UnsupportedChatModelProviderError extends Error {
  constructor(public provider: string) {
    super(`Unsupported chat model provider '${provider}'`);
    this.name = "chatModel.unsupportedProvider";
  }
}

export const CHAT_MODEL_PROVIDERS = [
  "openai",
  "anthropic",
  "ollama",
  "google-genai",
  "mistralai",
] as const;

export interface BuildChatModelOptions {
  maxTokens?: number;
  maxRetries?: number;
}

// Dynamic imports: @langchain/mistralai pulls in an ESM-only SDK that
// breaks CJS transforms if imported eagerly - same reason as backend's
// copy. Constructing an adapter makes no network call.
//
// Returns ToolCallingModel rather than BaseChatModel - with multiple
// @langchain/* provider packages installed, pnpm can resolve more than
// one copy of @langchain/core underneath them, which makes TypeScript
// treat each provider's BaseChatModel as structurally incompatible
// with this file's own import of the type. ToolCallingModel describes
// only what agent-loop.ts calls, and each provider is converted to it once
// in asToolCallingModel().
export async function buildChatModel(
  provider: string,
  credentials: ProviderCredentials,
  config: ProviderConfig,
  options: BuildChatModelOptions = {},
): Promise<ToolCallingModel> {
  const { maxTokens, maxRetries } = options;
  const retries = maxRetries !== undefined ? { maxRetries } : {};

  if (!config?.model) {
    throw new Error("config.model is required");
  }

  // Refuses private addresses when ALLOW_PRIVATE_ADDRESSES is off
  // (check-model-address.ts)
  await checkModelAddress(
    provider === "ollama"
      ? config.baseUrl || OLLAMA_DEFAULT_BASE_URL
      : config.baseUrl,
  );

  switch (provider) {
    case "openai": {
      const { ChatOpenAI } = await import("@langchain/openai");
      return asToolCallingModel(
        new ChatOpenAI({
          apiKey: credentials?.apiKey,
          model: config.model,
          ...retries,
          ...(maxTokens !== undefined ? { maxTokens } : {}),
          ...(config.baseUrl
            ? { configuration: { baseURL: config.baseUrl } }
            : {}),
        }),
      );
    }

    case "anthropic": {
      const { ChatAnthropic } = await import("@langchain/anthropic");
      return asToolCallingModel(
        new ChatAnthropic({
          apiKey: credentials?.apiKey,
          model: config.model,
          ...retries,
          ...(maxTokens !== undefined ? { maxTokens } : {}),
          ...(config.baseUrl ? { anthropicApiUrl: config.baseUrl } : {}),
        }),
      );
    }

    case "ollama": {
      const { ChatOllama } = await import("@langchain/ollama");
      return asToolCallingModel(
        new ChatOllama({
          model: config.model,
          ...retries,
          ...(maxTokens !== undefined ? { numPredict: maxTokens } : {}),
          ...(config.baseUrl ? { baseUrl: config.baseUrl } : {}),
        }),
      );
    }

    case "google-genai": {
      const { ChatGoogleGenerativeAI } =
        await import("@langchain/google-genai");
      return asToolCallingModel(
        new ChatGoogleGenerativeAI({
          apiKey: credentials?.apiKey,
          model: config.model,
          ...retries,
          ...(maxTokens !== undefined ? { maxOutputTokens: maxTokens } : {}),
          ...(config.baseUrl ? { baseUrl: config.baseUrl } : {}),
        }),
      );
    }

    case "mistralai": {
      const { ChatMistralAI } = await import("@langchain/mistralai");
      return asToolCallingModel(
        new ChatMistralAI({
          apiKey: credentials?.apiKey,
          model: config.model,
          ...retries,
          ...(maxTokens !== undefined ? { maxTokens } : {}),
          ...(config.baseUrl ? { serverURL: config.baseUrl } : {}),
        }),
      );
    }

    default:
      throw new UnsupportedChatModelProviderError(provider);
  }
}
