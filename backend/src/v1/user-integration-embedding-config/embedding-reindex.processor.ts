import { Process, Processor } from '@nestjs/bull';
import { Job } from 'bull';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { EmbeddingIndexerService } from './embedding-indexer.service';
import { EmbeddingReindexProducer } from './embedding-reindex.producer';

const PAGE_SIZE = 50;

@Processor('embedding-reindex')
export class EmbeddingReindexProcessor {
  constructor(
    private readonly embeddingIndexerService: EmbeddingIndexerService,
    private readonly embeddingReindexProducer: EmbeddingReindexProducer,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  // Low concurrency deliberately - each job calls out to a real embedding
  // provider (in practice, the homelab's Ollama on one GPU), so this
  // shouldn't compete heavily with other GPU-bound work the way
  // 'task-runner's higher concurrency (plain HTTP/IMAP calls, no GPU) can.
  @Process({ name: 'reindex-page', concurrency: 2 })
  async handleReindexPage(
    job: Job,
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
