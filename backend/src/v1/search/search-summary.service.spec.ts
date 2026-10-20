import { buildChatModel } from '../../common/llm/build-chat-model';
import { RagConfigNotFoundError } from '../rag-config/rag-config.error';

import { SearchSummaryService } from './search-summary.service';
import { searchLogs } from './search.log';
import {
  SEARCH_SUMMARY_MAX_RESULT_CHARS,
  buildSearchSummaryUserPrompt,
} from './search-summary.prompt';

jest.mock('../../common/llm/build-chat-model', () => ({
  buildChatModel: jest.fn(),
}));

const ragConfig = {
  id: 'rag-1',
  userId: 'user-1',
  provider: 'anthropic',
  name: 'Claude',
  credentials: { apiKey: 'sk-secret' },
  config: { model: 'claude-test' },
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

describe('SearchSummaryService', () => {
  let searchService: { search: jest.Mock };
  let ragConfigService: { readOneWithCredentialsForUser: jest.Mock };
  let logger: { logWithContext: jest.Mock; errorWithContext: jest.Mock };
  let invoke: jest.Mock;
  let service: SearchSummaryService;

  beforeEach(() => {
    searchService = {
      search: jest
        .fn()
        .mockResolvedValue({ total: 1, results: [searchResult] }),
    };
    ragConfigService = {
      readOneWithCredentialsForUser: jest.fn().mockResolvedValue(ragConfig),
    };
    logger = { logWithContext: jest.fn(), errorWithContext: jest.fn() };
    invoke = jest.fn().mockResolvedValue({ content: ' The summary. ' });
    (buildChatModel as jest.Mock).mockReset().mockResolvedValue({ invoke });

    service = new SearchSummaryService(
      searchService as any,
      ragConfigService as any,
      logger as any,
      { getLoggingContext: () => ({}) } as any,
    );
  });

  it('summarizes the results and strips credentials from the config', async () => {
    const output = await service.summarize('user-1', {
      ragConfigId: 'rag-1',
      q: 'plans',
      limit: 5,
    });

    expect(output.summary).toBe('The summary.');
    expect(output.status).toBe('processed from 1 result');
    expect(output.ragConfig).not.toHaveProperty('credentials');
    expect(output.ragConfig.name).toBe('Claude');

    expect(searchService.search).toHaveBeenCalledWith('user-1', {
      q: 'plans',
      limit: 5,
      debug: false,
    });
    expect(buildChatModel).toHaveBeenCalledWith(
      'anthropic',
      { apiKey: 'sk-secret' },
      { model: 'claude-test' },
      expect.objectContaining({ maxRetries: 1 }),
    );
    const [messages] = invoke.mock.calls[0];
    expect(messages[0].content).toContain('Be terse.');
    expect(messages[1].content).toContain('Quarterly planning notes');
  });

  it('joins content parts when the provider returns an array', async () => {
    invoke.mockResolvedValue({
      content: [
        { type: 'text', text: 'Part one. ' },
        { type: 'text', text: 'Part two.' },
      ],
    });

    const output = await service.summarize('user-1', {
      ragConfigId: 'rag-1',
      q: 'plans',
    });

    expect(output.summary).toBe('Part one. Part two.');
  });

  it('counts only the results that fit in the prompt', async () => {
    const long = 'x'.repeat(SEARCH_SUMMARY_MAX_RESULT_CHARS);
    const results = Array.from({ length: 20 }, (_, index) => ({
      ...searchResult,
      id: `content-${index}`,
      searchableText: long,
    }));
    searchService.search.mockResolvedValue({ total: 20, results });

    const output = await service.summarize('user-1', {
      ragConfigId: 'rag-1',
      q: 'plans',
    });

    const { includedCount } = buildSearchSummaryUserPrompt(
      'plans',
      results as any,
    );
    expect(includedCount).toBeLessThan(20);
    expect(output.status).toBe(`processed from ${includedCount} results`);
  });

  it('skips the model call when the search returns nothing', async () => {
    searchService.search.mockResolvedValue({ total: 0, results: [] });

    const output = await service.summarize('user-1', {
      ragConfigId: 'rag-1',
      q: 'plans',
    });

    expect(output).toMatchObject({
      summary: '',
      status: 'skipped from 0 results',
    });
    expect(buildChatModel).not.toHaveBeenCalled();
  });

  it('logs a provider failure and still returns, with a failed status', async () => {
    invoke.mockRejectedValue(new Error('401 invalid x-api-key'));

    const output = await service.summarize('user-1', {
      ragConfigId: 'rag-1',
      q: 'plans',
    });

    expect(output).toMatchObject({
      summary: '',
      status: 'failed from 1 result',
    });
    expect(output.ragConfig).not.toHaveProperty('credentials');
    expect(logger.errorWithContext).toHaveBeenCalledWith(
      searchLogs.summaryFailed.replace({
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
      service.summarize('user-1', { ragConfigId: 'rag-1', q: 'plans' }),
    ).rejects.toBeInstanceOf(RagConfigNotFoundError);
    expect(searchService.search).not.toHaveBeenCalled();
  });
});
