import { BaseChatModel } from '@langchain/core/language_models/chat_models';

export class UnsupportedChatModelProviderError extends Error {
  constructor(public provider: string) {
    super(`Unsupported chat model provider '${provider}'`);
    this.name = 'chatModel.unsupportedProvider';
  }
}

// Provider routing keys buildChatModel() supports - the chat-model
// counterpart of build-embeddings.ts, shared by rag_config and
// agent_config. Exported so DTO docs and tests can list them.
export const CHAT_MODEL_PROVIDERS = [
  'openai',
  'anthropic',
  'ollama',
  'google-genai',
  'mistralai',
] as const;

// Same shape as build-embeddings.ts (see that file): a routing function
// rather than a manifest/schema system, with `provider` picking the
// LangChain adapter and the raw `credentials`/`config` blobs passed
// through. `config.baseUrl` is optional for every provider - hosted APIs
// use their default endpoint, self-hosted or OpenAI-compatible servers
// (vLLM, LM Studio, OpenRouter, ...) go through 'openai' with a baseUrl.
//
// Dynamic imports for the same reason as build-embeddings.ts:
// @langchain/mistralai pulls in an ESM-only SDK that breaks Jest's CJS
// transform if imported eagerly.
//
// Constructing an adapter makes no network call, so this is safe to run
// on every save as validation (unsupported provider, missing model,
// missing API key) without spending tokens.
export async function buildChatModel(
  provider: string,
  credentials: Record<string, any>,
  config: Record<string, any>,
): Promise<BaseChatModel> {
  if (!config?.model) {
    throw new Error('config.model is required');
  }

  switch (provider) {
    case 'openai': {
      const { ChatOpenAI } = await import('@langchain/openai');
      return new ChatOpenAI({
        apiKey: credentials?.apiKey,
        model: config.model,
        ...(config.baseUrl
          ? { configuration: { baseURL: config.baseUrl } }
          : {}),
      });
    }

    case 'anthropic': {
      const { ChatAnthropic } = await import('@langchain/anthropic');
      return new ChatAnthropic({
        apiKey: credentials?.apiKey,
        model: config.model,
        ...(config.baseUrl ? { anthropicApiUrl: config.baseUrl } : {}),
      });
    }

    case 'ollama': {
      const { ChatOllama } = await import('@langchain/ollama');
      return new ChatOllama({
        model: config.model,
        ...(config.baseUrl ? { baseUrl: config.baseUrl } : {}),
      });
    }

    case 'google-genai': {
      const { ChatGoogleGenerativeAI } = await import(
        '@langchain/google-genai'
      );
      return new ChatGoogleGenerativeAI({
        apiKey: credentials?.apiKey,
        model: config.model,
        ...(config.baseUrl ? { baseUrl: config.baseUrl } : {}),
      });
    }

    case 'mistralai': {
      const { ChatMistralAI } = await import('@langchain/mistralai');
      return new ChatMistralAI({
        apiKey: credentials?.apiKey,
        model: config.model,
        ...(config.baseUrl ? { serverURL: config.baseUrl } : {}),
      });
    }

    default:
      throw new UnsupportedChatModelProviderError(provider);
  }
}
