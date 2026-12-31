import {
  Injectable,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { EventEmitter } from 'node:events';
import {
  ConcurrencyLimitStrategy,
  HatchetClient,
} from '@hatchet-dev/typescript-sdk/v1';
import { V1TaskStatus } from '@hatchet-dev/typescript-sdk/core';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

/**
 * The embedding-reindex queue, backed by Hatchet (Trello UVNgEs2U, Epic
 * Ur41rC5J). Replaced the Bull 'embedding-reindex' queue - the last Bull
 * queue - with the same job shape (`{ userIntegrationId, skip }`), the same
 * deterministic job id (`embedding-reindex:<id>:<skip>`) and the same
 * concurrency (2), following integration/_polling/task-runner.service.ts.
 *
 *   add()      -> enqueue one reindex page, unless the same page is already
 *                 queued or running (Bull silently dropped that duplicate;
 *                 here it's an explicit check against Hatchet's live runs)
 *   process()  -> register the handler the worker runs
 *   'failed'   -> emitted (job, error) when a page throws, for logging
 *
 * Config comes from the environment, read by the SDK itself:
 * HATCHET_CLIENT_TOKEN, HATCHET_CLIENT_HOST_PORT, HATCHET_CLIENT_TLS_STRATEGY,
 * HATCHET_CLIENT_API_URL.
 */

export const EMBEDDING_REINDEX_TASK_NAME = 'embedding-reindex-page';

const REINDEX_JOB_ID_KEY = 'reindexJobId';

// Same as Bull's concurrency: 2 pages at once - each page calls out to the
// embedding provider. Plus a per-integration key so one big reindex can't
// hold every slot while another integration's reindex waits.
const WORKER_SLOTS = 2;
const PER_INTEGRATION_MAX_RUNS = 1;

// Hatchet's defaults (60s run, 5m queue wait) are too short: a page embeds
// up to 50 items through a remote provider, and a large reindex queues many
// pages behind each other.
const EXECUTION_TIMEOUT = '30m';
const SCHEDULE_TIMEOUT = '168h';

// Bull ran reindex jobs with its default single attempt; keep that.
const RETRIES = 0;

const LIVE_RUN_LOOKBACK_MS = 30 * 24 * 60 * 60 * 1000;

export interface EmbeddingReindexJobData {
  userIntegrationId: string;
  skip: number;
}

export interface EmbeddingReindexJob {
  id: string;
  data: EmbeddingReindexJobData;
}

export type EmbeddingReindexHandler = (
  job: EmbeddingReindexJob,
) => Promise<Record<string, any>>;

@Injectable()
export class EmbeddingReindexQueue
  extends EventEmitter
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private client?: HatchetClient;
  private taskDeclaration?: any;
  private handler?: EmbeddingReindexHandler;
  private worker?: any;

  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {
    super();
  }

  // Created lazily so importing the module doesn't require Hatchet config.
  private get hatchet(): HatchetClient {
    if (!this.client) {
      this.client = HatchetClient.init();
    }
    return this.client;
  }

  private get task(): any {
    if (!this.taskDeclaration) {
      this.taskDeclaration = this.hatchet.task({
        name: EMBEDDING_REINDEX_TASK_NAME,
        retries: RETRIES,
        executionTimeout: EXECUTION_TIMEOUT,
        scheduleTimeout: SCHEDULE_TIMEOUT,
        concurrency: {
          expression: 'input.userIntegrationId',
          maxRuns: PER_INTEGRATION_MAX_RUNS,
          limitStrategy: ConcurrencyLimitStrategy.GROUP_ROUND_ROBIN,
        },
        // Hatchet types task input as a JSON object; ours is always
        // { userIntegrationId, skip }.
        fn: (input: any, ctx: any) =>
          this.run(input as EmbeddingReindexJobData, ctx),
      });
    }
    return this.taskDeclaration;
  }

  private async run(
    input: EmbeddingReindexJobData,
    ctx: any,
  ): Promise<Record<string, any>> {
    if (!this.handler) {
      throw new Error('EmbeddingReindexQueue: no handler registered');
    }
    const metadata = ctx.additionalMetadata?.() ?? {};
    const job: EmbeddingReindexJob = {
      id: metadata[REINDEX_JOB_ID_KEY] ?? ctx.workflowRunId(),
      data: input,
    };
    const handler = this.handler;
    // Every log line this page causes carries its jobId (see ContextService).
    return ContextService.runBackgroundJob(
      { jobId: job.id, runId: ctx.workflowRunId?.() },
      async () => {
        try {
          return (await handler(job)) ?? {};
        } catch (error) {
          this.emit('failed', job, error);
          throw error;
        }
      },
    );
  }

  process(handler: EmbeddingReindexHandler): void {
    this.handler = handler;
  }

  /**
   * Enqueues one page. Returns the job id and whether it was queued (false
   * when the same page is already queued or running).
   */
  async add(
    data: EmbeddingReindexJobData,
    jobId: string,
  ): Promise<{ id: string; queued: boolean }> {
    if (await this.isLive(jobId)) {
      return { id: jobId, queued: false };
    }
    await this.task.runNoWait(data, {
      additionalMetadata: { [REINDEX_JOB_ID_KEY]: jobId },
    });
    return { id: jobId, queued: true };
  }

  private async isLive(jobId: string): Promise<boolean> {
    const page = await this.hatchet.runs.list({
      since: new Date(Date.now() - LIVE_RUN_LOOKBACK_MS),
      statuses: [V1TaskStatus.QUEUED, V1TaskStatus.RUNNING],
      workflowNames: [EMBEDDING_REINDEX_TASK_NAME],
      additionalMetadata: { [REINDEX_JOB_ID_KEY]: jobId },
      onlyTasks: true,
      limit: 1,
    });
    return (page.rows?.length ?? 0) > 0;
  }

  /** Starts the worker if this process registered a handler. */
  async onApplicationBootstrap(): Promise<void> {
    if (!this.handler) return;
    const context = {
      module: 'EmbeddingReindexQueue',
      method: 'onApplicationBootstrap',
      ...this.contextService.getLoggingContext(),
    };
    try {
      this.worker = await this.hatchet.worker('canknowpy-embedding-reindex', {
        workflows: [this.task],
        slots: WORKER_SLOTS,
      });
      // start() resolves only when the worker stops, so don't await it.
      this.worker.start().catch((error: Error) => {
        this.logger.errorWithContext(
          `Embedding reindex worker stopped with an error: ${error.message}`,
          error.stack || '',
          context,
        );
      });
      this.logger.logWithContext(
        `Embedding reindex worker started (Hatchet, ${WORKER_SLOTS} slots)`,
        context,
      );
    } catch (error) {
      this.logger.errorWithContext(
        `Embedding reindex worker failed to start: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.stop();
    }
  }
}
