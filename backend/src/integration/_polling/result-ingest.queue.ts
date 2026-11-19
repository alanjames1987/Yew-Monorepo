import {
  Injectable,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import {
  ConcurrencyLimitStrategy,
  HatchetClient,
} from '@hatchet-dev/typescript-sdk/v1';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { TaskResultMessage, TaskResultService } from './task-result.service';

/**
 * The result channel (Epic Ur41rC5J, Phase 3): workers hand each finished
 * task's result to this queue, and the backend applies it
 * (TaskResultService.applyResult) - the step that lets workers stop writing
 * to the database themselves (Phase 4 moves them into their own project).
 *
 * - Hatchet task `ingest-integration-result`, applied by the backend's own
 *   worker.
 * - One at a time per user-integration (round robin across integrations),
 *   so two results for the same integration never interleave their
 *   read-merge-write of syncState.
 * - Retried with backoff; applyResult is safe to apply twice.
 *
 * Falls back to applying the result inline (in this process, exactly as
 * before Phase 3) when the message is too big for a Hatchet message or the
 * enqueue fails - nothing is lost. Phase 4 needs a real answer for large
 * payloads before workers leave this process.
 */

export const RESULT_INGEST_TASK_NAME = 'ingest-integration-result';

// Hatchet's client gRPC limit is 4 MB; leave headroom for the envelope.
export const MAX_QUEUED_RESULT_BYTES = 3 * 1024 * 1024;

const WORKER_SLOTS = 4;
const EXECUTION_TIMEOUT = '30m'; // saves can embed through a remote provider
const SCHEDULE_TIMEOUT = '168h';
const RETRIES = 3;
const BACKOFF = { factor: 2, maxSeconds: 60 };

export type ResultIngestPath =
  | 'queued'
  | 'inline-too-large'
  | 'inline-enqueue-failed';

@Injectable()
export class ResultIngestQueue
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private client?: HatchetClient;
  private taskDeclaration?: any;
  private worker?: any;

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

  private get task(): any {
    if (!this.taskDeclaration) {
      this.taskDeclaration = this.hatchet.task({
        name: RESULT_INGEST_TASK_NAME,
        retries: RETRIES,
        backoff: BACKOFF,
        executionTimeout: EXECUTION_TIMEOUT,
        scheduleTimeout: SCHEDULE_TIMEOUT,
        concurrency: {
          expression: 'input.userIntegrationId',
          maxRuns: 1,
          limitStrategy: ConcurrencyLimitStrategy.GROUP_ROUND_ROBIN,
        },
        fn: async (input: any, ctx: any) => {
          const message = input as TaskResultMessage;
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

  private async apply(message: TaskResultMessage): Promise<void> {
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

  /**
   * Hands a finished task's result to the backend. Returns which path it
   * took - normally 'queued'.
   */
  async submit(message: TaskResultMessage): Promise<ResultIngestPath> {
    const context = {
      module: 'ResultIngestQueue',
      method: 'submit',
      ...this.contextService.getLoggingContext(),
      userIntegrationId: message.userIntegrationId,
    };

    const bytes = Buffer.byteLength(JSON.stringify(message), 'utf8');
    if (bytes > MAX_QUEUED_RESULT_BYTES) {
      this.logger.warnWithContext(
        `Task result is ${bytes} bytes (over ${MAX_QUEUED_RESULT_BYTES}); applying inline instead of queueing`,
        { ...context, bytes },
      );
      await this.apply(message);
      return 'inline-too-large';
    }

    try {
      await this.task.runNoWait(message);
      this.logger.logWithContext(
        `Task result queued for ingest for ${message.taskType} ${message.jobId}: ${message.output?.length ?? 0} outputs, ${message.tasks?.length ?? 0} follow-up tasks, ${bytes} bytes`,
        {
          ...context,
          taskType: message.taskType,
          outputCount: message.output?.length ?? 0,
          followUpTaskCount: message.tasks?.length ?? 0,
          bytes,
        },
      );
      return 'queued';
    } catch (error) {
      this.logger.errorWithContext(
        `Queueing task result failed, applying inline instead: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      await this.apply(message);
      return 'inline-enqueue-failed';
    }
  }

  async onApplicationBootstrap(): Promise<void> {
    const context = {
      module: 'ResultIngestQueue',
      method: 'onApplicationBootstrap',
      ...this.contextService.getLoggingContext(),
    };
    try {
      this.worker = await this.hatchet.worker('yew-result-ingest', {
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
