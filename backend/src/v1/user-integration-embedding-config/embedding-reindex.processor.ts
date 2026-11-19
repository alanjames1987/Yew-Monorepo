import { Injectable, OnModuleInit } from '@nestjs/common';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { EmbeddingIndexerService } from './embedding-indexer.service';
import { EmbeddingReindexProducer } from './embedding-reindex.producer';
import {
  EmbeddingReindexJob,
  EmbeddingReindexQueue,
} from './embedding-reindex.queue';

const PAGE_SIZE = 50;

@Injectable()
export class EmbeddingReindexProcessor implements OnModuleInit {
  constructor(
    private readonly embeddingIndexerService: EmbeddingIndexerService,
    private readonly embeddingReindexProducer: EmbeddingReindexProducer,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly queue: EmbeddingReindexQueue,
  ) {}

  // Registers this as the reindex worker's handler (concurrency: the queue's
  // 2 worker slots).
  onModuleInit(): void {
    this.queue.process((job) => this.handleReindexPage(job));
  }

  // Low concurrency deliberately (2 slots, see EmbeddingReindexQueue) -
  // each job calls out to a real embedding provider.
  async handleReindexPage(
    job: EmbeddingReindexJob,
  ): Promise<{ processedInPage: number; done: boolean }> {
    const { userIntegrationId, skip } = job.data;

    const context = {
      module: 'EmbeddingReindexProcessor',
      method: 'handleReindexPage',
      ...this.contextService.getLoggingContext(),
      userIntegrationId,
      skip,
      jobId: job.id,
    };

    this.logger.logWithContext(
      `Reindexing page (skip=${skip}) for integration ${userIntegrationId}`,
      context,
    );

    const { processedInPage, done } =
      await this.embeddingIndexerService.reindexPage(
        userIntegrationId,
        skip,
        PAGE_SIZE,
      );

    if (!done) {
      await this.embeddingReindexProducer.enqueuePage(
        userIntegrationId,
        skip + PAGE_SIZE,
      );
    }

    this.logger.logWithContext(
      `Reindexed page (skip=${skip}, processed=${processedInPage}, done=${done}) for integration ${userIntegrationId}`,
      context,
    );

    return { processedInPage, done };
  }
}
