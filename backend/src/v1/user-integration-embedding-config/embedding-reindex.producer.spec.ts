import { Test, TestingModule } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bull';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { EmbeddingReindexProducer } from './embedding-reindex.producer';

describe('EmbeddingReindexProducer', () => {
  let producer: EmbeddingReindexProducer;
  let queue: { add: jest.Mock; on: jest.Mock };

  beforeEach(async () => {
    queue = {
      add: jest.fn().mockResolvedValue({ id: 'job-1' }),
      on: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmbeddingReindexProducer,
        { provide: getQueueToken('embedding-reindex'), useValue: queue },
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

    producer = module.get<EmbeddingReindexProducer>(EmbeddingReindexProducer);
  });

  it('enqueueReindex adds a page-0 job with a deterministic, dedup-friendly jobId', async () => {
    await producer.enqueueReindex('integration-1');

    expect(queue.add).toHaveBeenCalledWith(
      'reindex-page',
      { userIntegrationId: 'integration-1', skip: 0 },
      {
        jobId: 'embedding-reindex:integration-1:0',
        removeOnComplete: true,
        removeOnFail: true,
      },
    );
  });

  it('enqueuePage adds a job for the given skip offset', async () => {
    await producer.enqueuePage('integration-1', 50);

    expect(queue.add).toHaveBeenCalledWith(
      'reindex-page',
      { userIntegrationId: 'integration-1', skip: 50 },
      {
        jobId: 'embedding-reindex:integration-1:50',
        removeOnComplete: true,
        removeOnFail: true,
      },
    );
  });

  // Queue contract (Epic Ur41rC5J, Phase 0): the only queue events this
  // producer relies on, both for logging.
  it('onModuleInit listens for queue errors and failed jobs, and logs them', async () => {
    await producer.onModuleInit();

    const events = queue.on.mock.calls.map((call) => call[0]).sort();
    expect(events).toEqual(['error', 'failed']);

    const logger = (producer as any).logger;
    const onFailed = queue.on.mock.calls.find((c) => c[0] === 'failed')[1];
    onFailed(
      { id: 'j1', data: { userIntegrationId: 'integration-1' } },
      new Error('boom'),
    );
    expect(logger.errorWithContext).toHaveBeenCalledWith(
      expect.stringContaining('integration-1'),
      expect.any(String),
      expect.objectContaining({ jobId: 'j1' }),
    );
  });

  it('two calls for the same integration/skip produce the same jobId, so Bull dedups them', async () => {
    await producer.enqueueReindex('integration-1');
    await producer.enqueueReindex('integration-1');

    const jobIds = queue.add.mock.calls.map((call) => call[2].jobId);
    expect(jobIds[0]).toBe(jobIds[1]);
  });
});
