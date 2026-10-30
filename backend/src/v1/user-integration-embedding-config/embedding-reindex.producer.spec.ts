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

  it('two calls for the same integration/skip produce the same jobId, so Bull dedups them', async () => {
    await producer.enqueueReindex('integration-1');
    await producer.enqueueReindex('integration-1');

    const jobIds = queue.add.mock.calls.map((call) => call[2].jobId);
    expect(jobIds[0]).toBe(jobIds[1]);
  });
});
