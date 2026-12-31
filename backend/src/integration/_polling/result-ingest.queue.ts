import {
  Injectable,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import {
  Context,
  HatchetClient,
  JsonObject,
  Worker,
} from '@hatchet-dev/typescript-sdk/v1';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { TaskResultMessage, TaskResultService } from './task-result.service';
import {
  MAX_QUEUED_RESULT_BYTES,
  RESULT_INGEST_TASK_NAME,
  RESULT_INGEST_TASK_OPTIONS,
  ResultIngestTask,
} from './result-ingest.task';

// Re-exported for existing importers.
export { MAX_QUEUED_RESULT_BYTES, RESULT_INGEST_TASK_NAME };

/**
 * The result channel (Epic Ur41rC5J, Phase 3): workers hand each finished
 * task's result to this queue, and the backend applies it
 * (TaskResultService.applyResult) - the step that lets workers stop writing
 * to the database themselves (Phase 4 runs them in their own container).
 *
 * - Hatchet task `ingest-integration-result`, applied by the backend's own
 *   worker.
 * - One at a time per user-integration (round robin across integrations),
 *   so two results for the same integration never interleave their
 *   read-merge-write of syncState.
 * - Retried with backoff; applyResult is safe to apply twice.
 *
 * This is the API side: it runs the task. Workers enqueue it through
 * ResultSubmitter, which falls back to the internal worker API's `results`
 * endpoint (-> apply() here) for results too big for a Hatchet message or
 * when the enqueue fails - nothing is lost (Phase 4).
 */

const WORKER_SLOTS = 4;

@Injectable()
export class ResultIngestQueue
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private client?: HatchetClient;
  private taskDeclaration?: ResultIngestTask;
  private worker?: Worker;

  constructor(
    private readonly taskResultService: TaskResultService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private get hatchet(): HatchetClient {
    if (!this.client) {
      this.client = HatchetClient.init();
    }
    return this.client;
  }

  private get task(): ResultIngestTask {
    if (!this.taskDeclaration) {
      this.taskDeclaration = this.hatchet.task({
        ...RESULT_INGEST_TASK_OPTIONS,
        fn: async (input: JsonObject, ctx: Context<JsonObject>) => {
          // ResultSubmitter queues a TaskResultMessage, sent as JSON
          const message = input as unknown as TaskResultMessage;
          // Same jobId as the task that produced the result, so the save,
          // OpenSearch, embedding and follow-up log lines tie back to it.
          await ContextService.runBackgroundJob(
            {
              jobId: message.jobId,
              runId: ctx?.workflowRunId?.(),
              userId: message.jobData?.userId,
            },
            () => this.apply(message),
          );
          return {};
        },
      });
    }
    return this.taskDeclaration;
  }

  /**
   * Applies a result now, in this process: the queue's task body, and the
   * internal worker API's `results` endpoint (the worker's fallback for
   * results too large to queue or when enqueueing failed).
   */
  async apply(message: TaskResultMessage): Promise<void> {
    const started = Date.now();
    const context = {
      module: 'ResultIngestQueue',
      method: 'apply',
      ...this.contextService.getLoggingContext(),
      userIntegrationId: message.userIntegrationId,
      taskType: message.taskType,
    };
    try {
      await this.taskResultService.applyResult(message);
      this.logger.logWithContext(
        `Task result applied for ${message.taskType} ${message.jobId}: ${message.output?.length ?? 0} outputs, ${message.tasks?.length ?? 0} follow-up tasks, syncState ${message.syncState ? 'updated' : 'unchanged'} (${Date.now() - started}ms)`,
        {
          ...context,
          outputCount: message.output?.length ?? 0,
          followUpTaskCount: message.tasks?.length ?? 0,
          durationMs: Date.now() - started,
        },
      );
    } catch (error) {
      this.logger.errorWithContext(
        `Applying task result failed for user-integration ${message.userIntegrationId} (${message.output?.length ?? 0} outputs): ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack || '' : String(error),
        {
          module: 'ResultIngestQueue',
          method: 'apply',
          ...context,
        },
      );
      throw error;
    }
  }

  async onApplicationBootstrap(): Promise<void> {
    const context = {
      module: 'ResultIngestQueue',
      method: 'onApplicationBootstrap',
      ...this.contextService.getLoggingContext(),
    };
    try {
      this.worker = await this.hatchet.worker('canknowpy-result-ingest', {
        workflows: [this.task],
        slots: WORKER_SLOTS,
      });
      // start() resolves only when the worker stops, so don't await it.
      this.worker.start().catch((error: Error) => {
        this.logger.errorWithContext(
          `Result ingest worker stopped with an error: ${error.message}`,
          error.stack || '',
          context,
        );
      });
      this.logger.logWithContext(
        `Result ingest worker started (Hatchet, ${WORKER_SLOTS} slots)`,
        context,
      );
    } catch (error) {
      this.logger.errorWithContext(
        `Result ingest worker failed to start: ${error instanceof Error ? error.message : String(error)}`,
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
