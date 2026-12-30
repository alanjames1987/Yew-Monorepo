import { buildChatModel } from '../../common/llm/build-chat-model';
import { RagConfigNotFoundError } from '../rag-config/rag-config.error';

import { SearchRagService } from './search-rag.service';
import { searchLogs } from './search.log';
import {
  SEARCH_RAG_MAX_PASSAGE_TOKENS,
  buildSearchRagUserPrompt,
} from './search-rag.prompt';

const caller = {
  kind: 'user' as const,
  userId: 'user-1',
  organizationId: 'org-1',
  memberships: ['org-1'],
  grants: [{ permission: '*', organizationId: 'org-1' }],
};

jest.mock('../../common/llm/build-chat-model', () => ({
  buildChatModel: jest.fn(),
}));

const CHARS_PER_TOKEN = 4;

const ragConfig = {
  id: 'rag-1',
  userId: 'user-1',
  provider: 'anthropic',
  name: 'Claude',
  apiKey: 'sk-secret',
  model: 'claude-test',
  baseUrl: null,
  prompt: 'Be terse.',
  createdAt: new Date(),
  updatedAt: new Date(),
};

const searchResult = {
  id: 'content-1',
  integrationDomain: 'gmail',
  externalTimestamp: null,
  searchableText: 'Quarterly planning notes',
  content: {},
};

const summaryItem = {
  content: searchResult,
  passage: 'The most relevant passage about planning',
};

// model.stream() returns an async iterable of chunks, each shaped like a
// LangChain AIMessageChunk (only `.content` matters here).
function streamOf(...contents: unknown[]) {
  return {
    [Symbol.asyncIterator]: async function* () {
      for (const content of contents) {
        yield { content };
      }
    },
  };
}

describe('SearchRagService', () => {
  let searchService: { searchForRag: jest.Mock };
  let ragConfigService: { readOneWithCredentialsForUser: jest.Mock };
  let citationConfigService: { readOneWithCredentialsForUser: jest.Mock };
  let logger: { logWithContext: jest.Mock; errorWithContext: jest.Mock };
  let stream: jest.Mock;
  let onChunk: jest.Mock;
  let service: SearchRagService;

  beforeEach(() => {
    searchService = {
      searchForRag: jest
        .fn()
        .mockResolvedValue({ total: 1, items: [summaryItem] }),
    };
    ragConfigService = {
      readOneWithCredentialsForUser: jest.fn().mockResolvedValue(ragConfig),
    };
    citationConfigService = {
      readOneWithCredentialsForUser: jest.fn(),
    };
    logger = { logWithContext: jest.fn(), errorWithContext: jest.fn() };
    stream = jest.fn().mockResolvedValue(streamOf(' The summary. '));
    onChunk = jest.fn();
    (buildChatModel as jest.Mock).mockReset().mockResolvedValue({ stream });

    service = new SearchRagService(
      searchService as any,
      ragConfigService as any,
      logger as any,
      { getLoggingContext: () => ({}) } as any,
      citationConfigService as any,
    );
  });

  it('summarizes the passages and strips the apiKey from the config', async () => {
    const output = await service.summarize(
      caller,
      { ragConfigId: 'rag-1', q: 'plans', limit: 5 },
      onChunk,
    );

    expect(output.summary).toBe('The summary.');
    expect(output.status).toBe('processed from 1 result');
    expect(output.ragConfig).not.toHaveProperty('apiKey');
    expect(output.ragConfig.name).toBe('Claude');

    // The page's ragConfigId is stripped; the rest of the search input is
    // forwarded to the summary-specific retrieval.
    expect(searchService.searchForRag).toHaveBeenCalledWith(caller, {
      q: 'plans',
      limit: 5,
    });
    expect(buildChatModel).toHaveBeenCalledWith(
      'anthropic',
      { apiKey: 'sk-secret' },
      { model: 'claude-test', baseUrl: null },
      expect.objectContaining({ maxRetries: 1 }),
    );
    const [messages] = stream.mock.calls[0];
    expect(messages[0].content).toContain('Be terse.');
    // The passage, not the whole-document searchableText, is what the model
    // receives.
    expect(messages[1].content).toContain(
      'The most relevant passage about planning',
    );

    // Streamed as chunks arrive, not all at once at the end
    expect(onChunk).toHaveBeenCalledWith(' The summary. ');
  });

  it('streams each chunk as it arrives', async () => {
    stream.mockResolvedValue(streamOf('Part one. ', 'Part two.'));

    const output = await service.summarize(
      caller,
      { ragConfigId: 'rag-1', q: 'plans' },
      onChunk,
    );

    expect(output.summary).toBe('Part one. Part two.');
    expect(onChunk).toHaveBeenNthCalledWith(1, 'Part one. ');
    expect(onChunk).toHaveBeenNthCalledWith(2, 'Part two.');
  });

  it('joins content parts when a chunk returns an array', async () => {
    stream.mockResolvedValue(
      streamOf([
        { type: 'text', text: 'Part one. ' },
        { type: 'text', text: 'Part two.' },
      ]),
    );

    const output = await service.summarize(
      caller,
      { ragConfigId: 'rag-1', q: 'plans' },
      onChunk,
    );

    expect(output.summary).toBe('Part one. Part two.');
  });

  it('counts only the passages that fit in the prompt and logs the drop', async () => {
    const long = 'x'.repeat(SEARCH_RAG_MAX_PASSAGE_TOKENS * CHARS_PER_TOKEN);
    const items = Array.from({ length: 20 }, (_, index) => ({
      content: { ...searchResult, id: `content-${index}` },
      passage: long,
    }));
    searchService.searchForRag.mockResolvedValue({ total: 20, items });

    const output = await service.summarize(
      caller,
      { ragConfigId: 'rag-1', q: 'plans' },
      onChunk,
    );

    const { includedCount } = buildSearchRagUserPrompt('plans', items as any);
    expect(includedCount).toBeLessThan(20);
    expect(output.status).toBe(`processed from ${includedCount} results`);
    expect(logger.logWithContext).toHaveBeenCalledWith(
      searchLogs.ragContextTrimmed.replace({
        dropped: 20 - includedCount,
        total: 20,
        count: includedCount,
      }),
      expect.any(Object),
    );
  });

  it('skips the model call when the search returns nothing', async () => {
    searchService.searchForRag.mockResolvedValue({ total: 0, items: [] });

    const output = await service.summarize(
      caller,
      { ragConfigId: 'rag-1', q: 'plans' },
      onChunk,
    );

    expect(output).toMatchObject({
      summary: '',
      status: 'skipped from 0 results',
    });
    expect(buildChatModel).not.toHaveBeenCalled();
    expect(onChunk).not.toHaveBeenCalled();
  });

  it('logs a provider failure and still returns, with a failed status', async () => {
    stream.mockRejectedValue(new Error('401 invalid x-api-key'));

    const output = await service.summarize(
      caller,
      { ragConfigId: 'rag-1', q: 'plans' },
      onChunk,
    );

    expect(output).toMatchObject({
      summary: '',
      status: 'failed from 1 result',
    });
    expect(output.ragConfig).not.toHaveProperty('apiKey');
    expect(logger.errorWithContext).toHaveBeenCalledWith(
      searchLogs.ragFailed.replace({
        error:
          "Failed to summarize search results with RAG config 'rag-1': 401 invalid x-api-key",
      }),
      expect.any(String),
      expect.objectContaining({ ragConfigId: 'rag-1' }),
    );
  });

  it('does not search when the RAG config is not found', async () => {
    ragConfigService.readOneWithCredentialsForUser.mockRejectedValue(
      new RagConfigNotFoundError('rag-1'),
    );

    await expect(
      service.summarize(caller, { ragConfigId: 'rag-1', q: 'plans' }, onChunk),
    ).rejects.toBeInstanceOf(RagConfigNotFoundError);
    expect(searchService.searchForRag).not.toHaveBeenCalled();
  });
});
