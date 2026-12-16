import { Injectable } from '@nestjs/common';
import { HatchetClient, JsonObject } from '@hatchet-dev/typescript-sdk/v1';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { BackendClient } from './backend-client';
import {
  MAX_QUEUED_RESULT_BYTES,
  RESULT_INGEST_TASK_OPTIONS,
  ResultIngestTask,
} from './result-ingest.task';
import type { TaskResultMessage } from './task-result.service';

export type ResultIngestPath =
  'queued' | 'direct-too-large' | 'direct-enqueue-failed';

/**
 * The integration worker's side of the result channel (Epic Ur41rC5J,
 * Phase 4): hands each finished task's result to the backend.
 *
 * Normally enqueues the `ingest-integration-result` Hatchet task, which the
 * API's ResultIngestQueue runs. Results too large for a Hatchet message, or
 * whose enqueue failed, go straight to the backend over the internal worker
 * API (POST results), which applies them synchronously - nothing is lost.
 * Either way the worker never touches the database.
 */
@Injectable()
export class ResultSubmitter {
  private client?: HatchetClient;
  private taskDeclaration?: ResultIngestTask;

  constructor(
    private readonly backendClient: BackendClient,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private get hatchet(): HatchetClient {
    if (!this.client) {
      this.client = HatchetClient.init();
    }
    return this.client;
  }

  // Declared for enqueueing only - this process never runs it (no worker
  // registers it here), so its body is never called.
  private get task(): ResultIngestTask {
    if (!this.taskDeclaration) {
      this.taskDeclaration = this.hatchet.task({
        ...RESULT_INGEST_TASK_OPTIONS,
        fn: async () => {
          throw new Error(
            'ingest-integration-result runs in the API process, not the integration worker',
          );
        },
      });
    }
    return this.taskDeclaration;
  }

  async submit(message: TaskResultMessage): Promise<ResultIngestPath> {
    const context = {
      module: 'ResultSubmitter',
      method: 'submit',
      ...this.contextService.getLoggingContext(),
      userIntegrationId: message.userIntegrationId,
      taskType: message.taskType,
      outputCount: message.output?.length ?? 0,
      followUpTaskCount: message.tasks?.length ?? 0,
    };

    const bytes = Buffer.byteLength(JSON.stringify(message), 'utf8');
    if (bytes > MAX_QUEUED_RESULT_BYTES) {
      this.logger.warnWithContext(
        `Task result is ${bytes} bytes (over ${MAX_QUEUED_RESULT_BYTES}); sending it to the backend directly instead of queueing`,
        { ...context, bytes },
      );
      await this.backendClient.applyResult(message);
      this.logger.logWithContext(
        `Task result applied directly for ${message.taskType} ${message.jobId}`,
        { ...context, bytes },
      );
      return 'direct-too-large';
    }

    try {
      // Sent as JSON; ResultIngestQueue reads it back as a TaskResultMessage
      await this.task.runNoWait(message as unknown as JsonObject);
      this.logger.logWithContext(
        `Task result queued for ingest for ${message.taskType} ${message.jobId}: ${message.output?.length ?? 0} outputs, ${message.tasks?.length ?? 0} follow-up tasks, ${bytes} bytes`,
        { ...context, bytes },
      );
      return 'queued';
    } catch (error) {
      this.logger.errorWithContext(
        `Queueing task result failed, sending it to the backend directly: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      await this.backendClient.applyResult(message);
      this.logger.logWithContext(
        `Task result applied directly for ${message.taskType} ${message.jobId}`,
        context,
      );
      return 'direct-enqueue-failed';
    }
  }
}
