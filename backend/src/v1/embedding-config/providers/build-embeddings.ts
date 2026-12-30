import { Embeddings } from '@langchain/core/embeddings';

import {
  checkModelAddress,
  OLLAMA_DEFAULT_BASE_URL,
} from '../../../common/llm/check-model-address';

import { UnsupportedEmbeddingProviderError } from '../embedding-config.error';

// Provider routing keys buildEmbeddings() supports - exported so the
// request DTO can reject an unknown provider before anything is built.
// There's no 'anthropic' here: Anthropic has no embeddings API, and
// 'voyage' is the provider it recommends (see below).
export const EMBEDDING_PROVIDERS = [
  'openai',
  'ollama',
  'voyage',
  'google-genai',
  'mistralai',
] as const;

// The entire "provider registry" for V1 - a routing function, not a
// manifest/schema system (see plans/advanced-search-vector-embeddings.md
// "Provider adapters"). Provider *types* are code-defined here, not rows
// in a database table; `embedding_config` only stores which `provider`
// string was chosen plus its raw `credentials`/`config` blobs.
//
// Dynamic imports, deliberately - not just style. @langchain/mistralai
// transitively pulls in an ESM-only SDK that Jest's default CJS
// transform can't parse; importing it eagerly at module load time broke
// every test that imports this file at all (including transitively,
// through PollingService), regardless of which provider a given test
// actually exercises. Lazily importing only the provider actually in use
// avoids that, and as a side effect keeps every other provider's SDK out
// of memory for processes that never touch it.
//
// "voyage" covers what most people mean by "Anthropic embeddings" -
// Anthropic has no native embeddings API. Ships under @langchain/mongodb
// because MongoDB acquired Voyage AI in Feb 2025 - see the plan doc.
export async function buildEmbeddings(
  provider: string,
  credentials: Record<string, any>,
  config: Record<string, any>,
): Promise<Embeddings> {
  // Refuses private addresses when ALLOW_PRIVATE_ADDRESSES is off - runs on
  // save and before every use (see check-model-address.ts)
  await checkModelAddress(
    provider === 'ollama'
      ? config.baseUrl || OLLAMA_DEFAULT_BASE_URL
      : config.baseUrl,
  );

  switch (provider) {
    case 'openai': {
      const { OpenAIEmbeddings } = await import('@langchain/openai');
      return new OpenAIEmbeddings({
        apiKey: credentials.apiKey,
        model: config.model,
        ...(config.baseUrl
          ? { configuration: { baseURL: config.baseUrl } }
          : {}),
      });
    }

    case 'ollama': {
      const { OllamaEmbeddings } = await import('@langchain/ollama');
      return new OllamaEmbeddings({
        baseUrl: config.baseUrl,
        model: config.model,
      });
    }

    case 'voyage': {
      const { VoyageEmbeddings } = await import('@langchain/mongodb');
      return new VoyageEmbeddings({
        apiKey: credentials.apiKey,
        modelName: config.model,
        ...(config.baseUrl ? { basePath: config.baseUrl } : {}),
      });
    }

    case 'google-genai': {
      const { GoogleGenerativeAIEmbeddings } =
        await import('@langchain/google-genai');
      return new GoogleGenerativeAIEmbeddings({
        apiKey: credentials.apiKey,
        model: config.model,
      });
    }

    case 'mistralai': {
      const { MistralAIEmbeddings } = await import('@langchain/mistralai');
      return new MistralAIEmbeddings({
        apiKey: credentials.apiKey,
        model: config.model,
      });
    }

    default:
      throw new UnsupportedEmbeddingProviderError(provider);
  }
}
