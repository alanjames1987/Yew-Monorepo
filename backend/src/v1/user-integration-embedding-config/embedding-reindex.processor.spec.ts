import { Test, TestingModule } from '@nestjs/testing';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { EmbeddingReindexProcessor } from './embedding-reindex.processor';
import { EmbeddingIndexerService } from './embedding-indexer.service';
import { EmbeddingReindexProducer } from './embedding-reindex.producer';
import {
  EmbeddingReindexJob,
  EmbeddingReindexQueue,
} from './embedding-reindex.queue';

function buildJob(data: Record<string, any>): EmbeddingReindexJob {
  return { id: 'job-1', data } as EmbeddingReindexJob;
}

describe('EmbeddingReindexProcessor', () => {
  let processor: EmbeddingReindexProcessor;
  let embeddingIndexerService: EmbeddingIndexerService;
  let embeddingReindexProducer: EmbeddingReindexProducer;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmbeddingReindexProcessor,
        {
          provide: EmbeddingIndexerService,
          useValue: { reindexPage: jest.fn() },
        },
        {
          provide: EmbeddingReindexProducer,
          useValue: { enqueuePage: jest.fn() },
        },
        {
          provide: EmbeddingReindexQueue,
          useValue: { process: jest.fn() },
        },
        {
          provide: CustomLoggerService,
          useValue: {
            logWithContext: jest.fn(),
            debugWithContext: jest.fn(),
            errorWithContext: jest.fn(),
            warnWithContext: jest.fn(),
          },
        },
        {
          provide: ContextService,
          useValue: { getLoggingContext: jest.fn().mockReturnValue({}) },
        },
      ],
    }).compile();

    processor = module.get<EmbeddingReindexProcessor>(
      EmbeddingReindexProcessor,
    );
    embeddingIndexerService = module.get<EmbeddingIndexerService>(
      EmbeddingIndexerService,
    );
    embeddingReindexProducer = module.get<EmbeddingReindexProducer>(
      EmbeddingReindexProducer,
    );
  });

  it('enqueues the next page when the current page is not done', async () => {
    (embeddingIndexerService.reindexPage as jest.Mock).mockResolvedValue({
      processedInPage: 50,
      total: 120,
      done: false,
    });

    const result = await processor.handleReindexPage(
      buildJob({ userIntegrationId: 'integration-1', skip: 0 }),
    );

    expect(embeddingIndexerService.reindexPage).toHaveBeenCalledWith(
      'integration-1',
      0,
      50,
    );
    expect(embeddingReindexProducer.enqueuePage).toHaveBeenCalledWith(
      'integration-1',
      50,
    );
    expect(result).toEqual({ processedInPage: 50, done: false });
  });

  it('does not enqueue a next page once the reindex is done', async () => {
    (embeddingIndexerService.reindexPage as jest.Mock).mockResolvedValue({
      processedInPage: 20,
      total: 120,
      done: true,
    });

    const result = await processor.handleReindexPage(
      buildJob({ userIntegrationId: 'integration-1', skip: 100 }),
    );

    expect(embeddingReindexProducer.enqueuePage).not.toHaveBeenCalled();
    expect(result).toEqual({ processedInPage: 20, done: true });
  });

  it('does not enqueue a next page when the integration has no attached configs', async () => {
    (embeddingIndexerService.reindexPage as jest.Mock).mockResolvedValue({
      processedInPage: 0,
      total: 0,
      done: true,
    });

    await processor.handleReindexPage(
      buildJob({ userIntegrationId: 'integration-1', skip: 0 }),
    );

    expect(embeddingReindexProducer.enqueuePage).not.toHaveBeenCalled();
  });
});
