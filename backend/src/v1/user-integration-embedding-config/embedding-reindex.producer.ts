import { Injectable, OnModuleInit } from '@nestjs/common';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import {
  EmbeddingReindexJob,
  EmbeddingReindexQueue,
} from './embedding-reindex.queue';

// The on-ramp to the 'embedding-reindex' queue (Hatchet, via
// EmbeddingReindexQueue - Trello UVNgEs2U; was Bull) - mirrors
// PollingProducer's role for 'task-runner', scaled down to this queue's
// much simpler usage pattern (one reindex kicked off occasionally per
// attach/manual-reindex action, not a continuous high-volume stream), so
// this deliberately skips PollingProducer's 'duplicated'-event self-heal
// and periodic cleanup sweep - that machinery exists to recover from a
// specific removeOnComplete/removeOnFail misconfiguration incident, which
// isn't a risk here since both are set correctly from the start.
@Injectable()
export class EmbeddingReindexProducer implements OnModuleInit {
  constructor(
    private readonly queue: EmbeddingReindexQueue,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  // Logs failed pages. (Under Bull this also logged queue/Redis 'error'
  // events; Hatchet connection errors are logged by the SDK itself.)
  onModuleInit(): void {
    const context = {
      module: 'EmbeddingReindexProducer',
      method: 'onModuleInit',
      ...this.contextService.getLoggingContext(),
    };

    this.queue.on('failed', (job: EmbeddingReindexJob, error: Error) => {
      this.logger.errorWithContext(
        `Embedding reindex job ${job.id} failed (userIntegrationId=${job.data?.userIntegrationId}): ${error.message}`,
        error.stack || '',
        { ...context, jobId: job.id },
      );
    });
  }

  /**
   * Kicks off a reindex at page 0. The jobId is deterministic and
   * permanent for (userIntegrationId, skip=0) - Bull silently no-ops a
   * duplicate enqueue while a reindex for this exact integration is
   * already queued/running (same dedup trick as PollingProducer's
   * content-derived jobIds), rather than starting a redundant second pass.
   * Safe to rely on: EmbeddingIndexerService.reindexPage re-reads whatever
   * embedding configs are currently attached on every page it processes,
   * so a second attach landing while a reindex is already in flight still
   * gets covered by the pass already running.
   */
  async enqueueReindex(userIntegrationId: string): Promise<void> {
    await this.enqueuePage(userIntegrationId, 0);
  }

  /** Called by EmbeddingReindexProcessor itself to chain the next page. */
  async enqueuePage(userIntegrationId: string, skip: number): Promise<void> {
    const context = {
      module: 'EmbeddingReindexProducer',
      method: 'enqueuePage',
      ...this.contextService.getLoggingContext(),
      userIntegrationId,
      skip,
    };

    const jobId = this.generateJobId(userIntegrationId, skip);

    // Skipped (queued=false) when this exact page is already queued or
    // running - the same dedup Bull's jobId gave us.
    const job = await this.queue.add({ userIntegrationId, skip }, jobId);

    this.logger.debugWithContext(
      job.queued
        ? `Enqueued embedding reindex page (userIntegrationId=${userIntegrationId}, skip=${skip}, jobId=${job.id})`
        : `Skipped embedding reindex page - already queued or running (jobId=${job.id})`,
      context,
    );
  }

  private generateJobId(userIntegrationId: string, skip: number): string {
    return `embedding-reindex:${userIntegrationId}:${skip}`;
  }
}
