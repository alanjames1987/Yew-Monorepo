import { Injectable, OnModuleInit } from '@nestjs/common';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { BackendClient } from './backend-client';
import { TaskRunnerService, TaskRunSummary } from './task-runner.service';
import type { TaskEventJob } from './polling-job';
import { redactJobData, TaskEvent, TaskEventMessage } from './task-event';

/**
 * Integration worker side of the task ledger (Epic Ur41rC5J, Phase 4): the
 * worker's TaskRunnerService emits a task's lifecycle events ('active',
 * 'completed', 'failed', and 'waiting' for retries it schedules) in the
 * worker process, where nothing records them. This forwards each one to the
 * backend (POST /internal/worker/task-event), which re-emits it for
 * TaskMirrorService.
 *
 * Events for the same job are sent one after another, in order, so a
 * 'completed' can never overtake its 'active'. Secrets are stripped from the
 * job data before it leaves the worker. A failed forward is logged, not
 * thrown - the ledger's reconcile sweep retires anything left behind, just
 * as it does for lost in-process events.
 */
@Injectable()
export class TaskEventForwarder implements OnModuleInit {
  private readonly chains = new Map<string, Promise<void>>();

  constructor(
    private readonly taskRunner: TaskRunnerService,
    private readonly backendClient: BackendClient,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  onModuleInit(): void {
    this.taskRunner.on('waiting', (job: TaskEventJob) =>
      this.forward('waiting', job),
    );
    this.taskRunner.on('active', (job: TaskEventJob) =>
      this.forward('active', job),
    );
    this.taskRunner.on(
      'completed',
      (job: TaskEventJob, result: TaskRunSummary | null) =>
        this.forward('completed', job, {
          result: result && typeof result === 'object' ? result : undefined,
        }),
    );
    this.taskRunner.on('failed', (job: TaskEventJob, error: unknown) =>
      this.forward('failed', job, {
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }

  /** Resolves once every event queued so far has been sent (for tests). */
  async flush(): Promise<void> {
    await Promise.all(Array.from(this.chains.values()));
  }

  private forward(
    event: TaskEvent,
    job: TaskEventJob,
    extra: Pick<TaskEventMessage, 'result' | 'error'> = {},
  ): void {
    const message: TaskEventMessage = {
      event,
      job: {
        id: String(job.id),
        data: redactJobData(job.data),
        attemptsMade: job.attemptsMade ?? 0,
      },
      ...extra,
    };
    const key = message.job.id;
    const context = {
      module: 'TaskEventForwarder',
      method: 'forward',
      ...this.contextService.getLoggingContext(),
      jobId: key,
      event,
    };

    const previous = this.chains.get(key) ?? Promise.resolve();
    const next = previous
      .then(() => this.backendClient.sendTaskEvent(message))
      .catch((error) => {
        this.logger.warnWithContext(
          `Forwarding task event ${event} for job ${key} failed: ${error instanceof Error ? error.message : String(error)}`,
          context,
        );
      });
    this.chains.set(key, next);
    void next.finally(() => {
      if (this.chains.get(key) === next) {
        this.chains.delete(key);
      }
    });
  }
}
