// Deliberately duplicated from backend/src/common/llm/build-chat-model.ts,
// not imported - the agent is a fully separate project and must not share
// code with the backend or any other project in this monorepo. All
// cross-service communication happens over the network (MCP, the
// bootstrap HTTP request, SSE), never through shared code. Keep this in
// sync with the backend's copy manually if the provider routing ever
// changes on either side.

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
// Returns `Promise<any>` rather than BaseChatModel - with multiple
// @langchain/* provider packages installed, pnpm can resolve more than
// one copy of @langchain/core underneath them, which makes TypeScript
// treat each provider's BaseChatModel as structurally incompatible
// with this file's own import of the type. The only consumer
// (agent-loop.ts) already treats the model as loosely-typed via
// bindTools() anyway.
export async function buildChatModel(
  provider: string,
  credentials: Record<string, any>,
  config: Record<string, any>,
  options: BuildChatModelOptions = {},
): Promise<any> {
  const { maxTokens, maxRetries } = options;
  const retries = maxRetries !== undefined ? { maxRetries } : {};

  if (!config?.model) {
    throw new Error("config.model is required");
  }

  switch (provider) {
    case "openai": {
      const { ChatOpenAI } = await import("@langchain/openai");
      return new ChatOpenAI({
        apiKey: credentials?.apiKey,
        model: config.model,
        ...retries,
        ...(maxTokens !== undefined ? { maxTokens } : {}),
        ...(config.baseUrl
          ? { configuration: { baseURL: config.baseUrl } }
          : {}),
      });
    }

    case "anthropic": {
      const { ChatAnthropic } = await import("@langchain/anthropic");
      return new ChatAnthropic({
        apiKey: credentials?.apiKey,
        model: config.model,
        ...retries,
        ...(maxTokens !== undefined ? { maxTokens } : {}),
        ...(config.baseUrl ? { anthropicApiUrl: config.baseUrl } : {}),
      });
    }

    case "ollama": {
      const { ChatOllama } = await import("@langchain/ollama");
      return new ChatOllama({
        model: config.model,
        ...retries,
        ...(maxTokens !== undefined ? { numPredict: maxTokens } : {}),
        ...(config.baseUrl ? { baseUrl: config.baseUrl } : {}),
      });
    }

    case "google-genai": {
      const { ChatGoogleGenerativeAI } =
        await import("@langchain/google-genai");
      return new ChatGoogleGenerativeAI({
        apiKey: credentials?.apiKey,
        model: config.model,
        ...retries,
        ...(maxTokens !== undefined ? { maxOutputTokens: maxTokens } : {}),
        ...(config.baseUrl ? { baseUrl: config.baseUrl } : {}),
      });
    }

    case "mistralai": {
      const { ChatMistralAI } = await import("@langchain/mistralai");
      return new ChatMistralAI({
        apiKey: credentials?.apiKey,
        model: config.model,
        ...retries,
        ...(maxTokens !== undefined ? { maxTokens } : {}),
        ...(config.baseUrl ? { serverURL: config.baseUrl } : {}),
      });
    }

    default:
      throw new UnsupportedChatModelProviderError(provider);
  }
}
