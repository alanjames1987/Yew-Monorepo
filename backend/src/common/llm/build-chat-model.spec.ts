import {
  buildChatModel,
  CHAT_MODEL_PROVIDERS,
  UnsupportedChatModelProviderError,
} from './build-chat-model';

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
      { model: 'gpt-5', baseUrl: 'http://vllm.local/v1' },
    );

    expect(model.constructor.name).toBe('ChatOpenAI');
    expect(model.model).toBe('gpt-5');
    expect(model.clientConfig.baseURL).toBe('http://vllm.local/v1');
  });

  it('builds an Anthropic model, with baseUrl as the API URL', async () => {
    const model: any = await buildChatModel(
      'anthropic',
      { apiKey: 'sk-ant-test' },
      { model: 'claude-sonnet-5-5', baseUrl: 'http://proxy.local' },
    );

    expect(model.constructor.name).toBe('ChatAnthropic');
    expect(model.model).toBe('claude-sonnet-5-5');
    expect(model.apiUrl).toBe('http://proxy.local');
  });

  it('builds an Ollama model without credentials', async () => {
    const model: any = await buildChatModel(
      'ollama',
      {},
      { model: 'qwen3:8b', baseUrl: 'http://ollama.local:11434' },
    );

    expect(model.constructor.name).toBe('ChatOllama');
    expect(model.model).toBe('qwen3:8b');
    expect(model.baseUrl).toBe('http://ollama.local:11434');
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
      { model: 'mistral-large-latest', baseUrl: 'http://mistral.local' },
    );

    expect(model._mock).toBe('ChatMistralAI');
    expect(model.apiKey).toBe('m-test');
    expect(model.model).toBe('mistral-large-latest');
    expect(model.serverURL).toBe('http://mistral.local');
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
});
