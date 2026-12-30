import { BaseChatModel } from '@langchain/core/language_models/chat_models';

import {
  checkModelAddress,
  OLLAMA_DEFAULT_BASE_URL,
} from './check-model-address';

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
// Constructing an adapter makes no network call - validateChatModel()
// below is what actually checks a config against its provider.
export interface BuildChatModelOptions {
  // Caps the response length (each provider names this differently)
  maxTokens?: number;
  maxRetries?: number;
}

export async function buildChatModel(
  provider: string,
  credentials: Record<string, any>,
  config: Record<string, any>,
  options: BuildChatModelOptions = {},
): Promise<BaseChatModel> {
  const { maxTokens, maxRetries } = options;
  const retries = maxRetries !== undefined ? { maxRetries } : {};

  if (!config?.model) {
    throw new Error('config.model is required');
  }

  // Refuses private addresses when ALLOW_PRIVATE_ADDRESSES is off - runs on
  // save (validateChatModel) and before every use (check-model-address.ts)
  await checkModelAddress(
    provider === 'ollama'
      ? config.baseUrl || OLLAMA_DEFAULT_BASE_URL
      : config.baseUrl,
  );

  switch (provider) {
    case 'openai': {
      const { ChatOpenAI } = await import('@langchain/openai');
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

    case 'anthropic': {
      const { ChatAnthropic } = await import('@langchain/anthropic');
      return new ChatAnthropic({
        apiKey: credentials?.apiKey,
        model: config.model,
        ...retries,
        ...(maxTokens !== undefined ? { maxTokens } : {}),
        ...(config.baseUrl ? { anthropicApiUrl: config.baseUrl } : {}),
      });
    }

    case 'ollama': {
      const { ChatOllama } = await import('@langchain/ollama');
      return new ChatOllama({
        model: config.model,
        ...retries,
        ...(maxTokens !== undefined ? { numPredict: maxTokens } : {}),
        ...(config.baseUrl ? { baseUrl: config.baseUrl } : {}),
      });
    }

    case 'google-genai': {
      const { ChatGoogleGenerativeAI } =
        await import('@langchain/google-genai');
      return new ChatGoogleGenerativeAI({
        apiKey: credentials?.apiKey,
        model: config.model,
        ...retries,
        ...(maxTokens !== undefined ? { maxOutputTokens: maxTokens } : {}),
        ...(config.baseUrl ? { baseUrl: config.baseUrl } : {}),
      });
    }

    case 'mistralai': {
      const { ChatMistralAI } = await import('@langchain/mistralai');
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

// How long save-time validation waits for the provider. Generous because
// a self-hosted Ollama may have to load the model into memory first.
export const CHAT_MODEL_VALIDATION_TIMEOUT_MS = 60_000;

// The tiny request validateChatModel() sends, and the cap on the reply -
// enough for "OK" plus slack, so validating costs a handful of tokens.
const VALIDATION_PROMPT = 'Reply with the single word OK.';
const VALIDATION_MAX_TOKENS = 16;

/**
 * Save-time validation, the chat-model counterpart of the embedding
 * config's embedQuery("ok") call: builds the adapter and sends one tiny
 * request, so a wrong API key, an unknown model or an unreachable base URL
 * fails on save rather than the first time the config is used. Throws the
 * raw LangChain/provider error. Costs a few tokens per save on hosted
 * providers.
 */
export async function validateChatModel(
  provider: string,
  credentials: Record<string, any>,
  config: Record<string, any>,
): Promise<void> {
  const model = await buildChatModel(provider, credentials, config, {
    maxTokens: VALIDATION_MAX_TOKENS,
    // One retry for a transient blip - auth and unknown-model errors
    // aren't retried by LangChain anyway
    maxRetries: 1,
  });

  await model.invoke(VALIDATION_PROMPT, {
    signal: AbortSignal.timeout(CHAT_MODEL_VALIDATION_TIMEOUT_MS),
  });
}
