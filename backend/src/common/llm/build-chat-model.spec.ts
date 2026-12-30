import {
  buildChatModel,
  CHAT_MODEL_PROVIDERS,
  UnsupportedChatModelProviderError,
  validateChatModel,
} from './build-chat-model';
import { PrivateModelAddressError } from './check-model-address';

import {
  FAKE_LLM_API_KEY,
  FAKE_LLM_MODEL,
  FakeLlmServer,
  startFakeLlmServer,
} from '../../../test/util/fake-llm-server';

// @langchain/mistralai pulls in an ESM-only SDK that Jest's CJS transform
// can't parse (see build-embeddings.ts), so it's mocked. The other
// providers are real LangChain classes - constructing one makes no
// network call, so these tests check the options actually land.
jest.mock('@langchain/mistralai', () => ({
  ChatMistralAI: jest.fn().mockImplementation((fields) => ({
    _mock: 'ChatMistralAI',
    ...fields,
  })),
}));

describe('buildChatModel', () => {
  const PROVIDER_KEY_ENV_VARS = [
    'OPENAI_API_KEY',
    'ANTHROPIC_API_KEY',
    'GOOGLE_API_KEY',
    'MISTRAL_API_KEY',
  ];
  const savedEnv: Record<string, string | undefined> = {};

  // Provider SDKs fall back to these env vars, which would hide a
  // missing-key validation failure on a machine that has one set.
  beforeAll(() => {
    for (const key of PROVIDER_KEY_ENV_VARS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterAll(() => {
    for (const key of PROVIDER_KEY_ENV_VARS) {
      if (savedEnv[key] !== undefined) {
        process.env[key] = savedEnv[key];
      }
    }
  });

  it('lists every provider it routes', () => {
    expect([...CHAT_MODEL_PROVIDERS]).toEqual([
      'openai',
      'anthropic',
      'ollama',
      'google-genai',
      'mistralai',
    ]);
  });

  it('builds an OpenAI model, with baseUrl as the client baseURL', async () => {
    const model: any = await buildChatModel(
      'openai',
      { apiKey: 'sk-test' },
      { model: 'gpt-5', baseUrl: 'http://203.0.113.10/v1' },
    );

    expect(model.constructor.name).toBe('ChatOpenAI');
    expect(model.model).toBe('gpt-5');
    expect(model.clientConfig.baseURL).toBe('http://203.0.113.10/v1');
  });

  it('builds an Anthropic model, with baseUrl as the API URL', async () => {
    const model: any = await buildChatModel(
      'anthropic',
      { apiKey: 'sk-ant-test' },
      { model: 'claude-sonnet-5-5', baseUrl: 'http://203.0.113.11' },
    );

    expect(model.constructor.name).toBe('ChatAnthropic');
    expect(model.model).toBe('claude-sonnet-5-5');
    expect(model.apiUrl).toBe('http://203.0.113.11');
  });

  it('builds an Ollama model without credentials', async () => {
    const model: any = await buildChatModel(
      'ollama',
      {},
      { model: 'qwen3:8b', baseUrl: 'http://203.0.113.12:11434' },
    );

    expect(model.constructor.name).toBe('ChatOllama');
    expect(model.model).toBe('qwen3:8b');
    expect(model.baseUrl).toBe('http://203.0.113.12:11434');
  });

  it('builds a Google GenAI model', async () => {
    const model: any = await buildChatModel(
      'google-genai',
      { apiKey: 'g-test' },
      { model: 'gemini-3-pro' },
    );

    expect(model.constructor.name).toBe('ChatGoogleGenerativeAI');
    expect(model.model).toBe('gemini-3-pro');
  });

  it('builds a Mistral model, with baseUrl as the server URL', async () => {
    const model: any = await buildChatModel(
      'mistralai',
      { apiKey: 'm-test' },
      { model: 'mistral-large-latest', baseUrl: 'http://203.0.113.13' },
    );

    expect(model._mock).toBe('ChatMistralAI');
    expect(model.apiKey).toBe('m-test');
    expect(model.model).toBe('mistral-large-latest');
    expect(model.serverURL).toBe('http://203.0.113.13');
  });

  it('leaves out baseUrl options when no baseUrl is set', async () => {
    const model: any = await buildChatModel(
      'mistralai',
      { apiKey: 'm-test' },
      { model: 'mistral-large-latest' },
    );

    expect(model).not.toHaveProperty('serverURL');
  });

  it('throws UnsupportedChatModelProviderError for an unknown provider', async () => {
    await expect(
      buildChatModel('not-a-provider', {}, { model: 'x' }),
    ).rejects.toBeInstanceOf(UnsupportedChatModelProviderError);
  });

  it('throws when config.model is missing', async () => {
    await expect(
      buildChatModel('openai', { apiKey: 'sk-test' }, {}),
    ).rejects.toThrow('config.model is required');
  });

  it("throws when a provider that requires a key doesn't get one", async () => {
    await expect(
      buildChatModel('anthropic', {}, { model: 'claude-sonnet-5-5' }),
    ).rejects.toThrow();
  });

  it("passes maxTokens and maxRetries under each provider's own option name", async () => {
    const options = { maxTokens: 16, maxRetries: 1 };

    const openai: any = await buildChatModel(
      'openai',
      { apiKey: 'sk-test' },
      { model: 'gpt-5' },
      options,
    );
    expect(openai.maxTokens).toBe(16);

    const anthropic: any = await buildChatModel(
      'anthropic',
      { apiKey: 'sk-ant-test' },
      { model: 'claude-sonnet-5-5' },
      options,
    );
    expect(anthropic.maxTokens).toBe(16);

    const ollama: any = await buildChatModel(
      'ollama',
      {},
      { model: 'qwen3:8b' },
      options,
    );
    expect(ollama.numPredict).toBe(16);
  });
});

// Real LangChain adapters against a local fake of each provider's API
// (test/util/fake-llm-server.ts), so these cover the actual request and
// response handling for the three first-pass providers.
describe('validateChatModel', () => {
  let server: FakeLlmServer;

  // baseUrl per provider: the OpenAI SDK expects the /v1 prefix in its
  // baseURL, Anthropic's and Ollama's add their own paths
  const baseUrlFor = (provider: string) =>
    provider === 'openai' ? `${server.url}/v1` : server.url;

  const credentialsFor = (provider: string, apiKey = FAKE_LLM_API_KEY) =>
    provider === 'ollama' ? {} : { apiKey };

  beforeAll(async () => {
    server = await startFakeLlmServer();
  });

  afterAll(async () => {
    await server.close();
  });

  describe.each(['openai', 'anthropic', 'ollama'])('%s', (provider) => {
    it('resolves when the provider answers', async () => {
      const before = server.requests.length;

      await expect(
        validateChatModel(provider, credentialsFor(provider), {
          model: FAKE_LLM_MODEL,
          baseUrl: baseUrlFor(provider),
        }),
      ).resolves.toBeUndefined();

      // Exactly one request - validation must not retry on success
      expect(server.requests.length - before).toBe(1);
    });

    it('rejects an unknown model', async () => {
      await expect(
        validateChatModel(provider, credentialsFor(provider), {
          model: 'no-such-model',
          baseUrl: baseUrlFor(provider),
        }),
      ).rejects.toThrow(/no-such-model|not found|404/i);
    });

    it('rejects an unreachable base URL', async () => {
      await expect(
        validateChatModel(provider, credentialsFor(provider), {
          model: FAKE_LLM_MODEL,
          // Port 1 is reserved and never listening
          baseUrl:
            provider === 'openai'
              ? 'http://127.0.0.1:1/v1'
              : 'http://127.0.0.1:1',
        }),
      ).rejects.toThrow();
    });
  });

  it.each(['openai', 'anthropic'])(
    '%s rejects a wrong API key',
    async (provider) => {
      await expect(
        validateChatModel(provider, credentialsFor(provider, 'sk-wrong'), {
          model: FAKE_LLM_MODEL,
          baseUrl: baseUrlFor(provider),
        }),
      ).rejects.toThrow(/api key|x-api-key|401/i);
    },
  );

  it('rejects an unsupported provider without any request', async () => {
    const before = server.requests.length;

    await expect(
      validateChatModel('not-a-provider', {}, { model: FAKE_LLM_MODEL }),
    ).rejects.toBeInstanceOf(UnsupportedChatModelProviderError);

    expect(server.requests.length).toBe(before);
  });

  describe('with ALLOW_PRIVATE_ADDRESSES=false', () => {
    const saved = process.env.ALLOW_PRIVATE_ADDRESSES;

    beforeEach(() => {
      process.env.ALLOW_PRIVATE_ADDRESSES = 'false';
    });

    afterEach(() => {
      if (saved === undefined) {
        delete process.env.ALLOW_PRIVATE_ADDRESSES;
      } else {
        process.env.ALLOW_PRIVATE_ADDRESSES = saved;
      }
    });

    it.each(['openai', 'anthropic', 'ollama'])(
      '%s refuses a localhost base URL without sending a request',
      async (provider) => {
        const before = server.requests.length;

        await expect(
          validateChatModel(provider, credentialsFor(provider), {
            model: FAKE_LLM_MODEL,
            baseUrl: baseUrlFor(provider),
          }),
        ).rejects.toBeInstanceOf(PrivateModelAddressError);

        expect(server.requests.length).toBe(before);
      },
    );

    it("refuses Ollama with no base URL, since Ollama's default is localhost", async () => {
      await expect(
        buildChatModel('ollama', {}, { model: FAKE_LLM_MODEL }),
      ).rejects.toBeInstanceOf(PrivateModelAddressError);
    });
  });
});
