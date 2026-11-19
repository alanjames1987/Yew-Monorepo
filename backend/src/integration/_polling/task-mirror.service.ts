import { Injectable, OnModuleInit } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import {
  UserIntegrationContentTaskService,
  UserIntegrationContentTaskSyncInput,
} from '../../v1/user-integration-content-task/user-integration-content-task.service';

import { userIntegrationContentTaskLogs } from '../../v1/user-integration-content-task/user-integration-content-task.log';

import { TaskRunnerJob, TaskRunnerService } from './task-runner.service';

type Job = TaskRunnerJob;

// Keys in a task-runner job's data that hold secrets or runtime-injected blobs - never
// persist these to the mirror table (see docs/skills integration contract).
const REDACTED_KEYS = ['credentials', 'config', 'syncState'];

// The reconcile sweep compares the live ledger rows against the jobs the broker
// still owns and retires any live row the broker no longer has - the durable fix
// for lost lifecycle events (a container recreate drops the 'completed' event),
// and the guard that stops a phantom live row from poison-pilling the producer's
// de-dup. The grace window protects a just-reserved 'queued' row from being swept
// before its broker job is observable (the producer inserts the row, then enqueues).
const RECONCILE_INTERVAL_MS = 10 * 60 * 1000; // every 10 minutes
const RECONCILE_GRACE_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Mirrors the `task-runner` lifecycle (Hatchet, via TaskRunnerService's
 * events) into Postgres (via UserIntegrationContentTaskService) so
 * the task table is a durable, queryable copy of what the queue is doing. Pure
 * observer: it attaches queue listeners exactly like PollingProducer does and
 * never influences job execution - every write is wrapped so a mirror failure
 * can never break the queue. Lives in PollingModule because that's where the
 * Bull connection is configured and where the workers (which emit local
 * `active`/`completed`/`failed` events) actually run.
 */
@Injectable()
export class TaskMirrorService implements OnModuleInit {
  constructor(
    private readonly queue: TaskRunnerService,
    private readonly taskService: UserIntegrationContentTaskService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  onModuleInit(): void {
    // Every event passes the full job. Each handler is self-contained and
    // swallowed by safeWrite so a DB hiccup never propagates into the queue.
    // There is no 'stalled' event under Hatchet: a dead worker's task is
    // re-run elsewhere and emits 'active' again.
    this.queue.on('waiting', async (job: Job) => {
      await this.safeWrite(job, () =>
        this.taskService.recordQueued(this.toInput(job)),
      );
    });

    this.queue.on('active', async (job: Job) => {
      await this.safeWrite(job, () =>
        this.taskService.markActive(this.toInput(job)),
      );
    });

    this.queue.on('completed', async (job: Job, result: any) => {
      await this.safeWrite(job, () =>
        this.taskService.markCompleted({
          ...this.toInput(job),
          outputCount: result?.outputCount,
          followUpTaskCount: result?.followUpTaskCount,
        }),
      );
    });

    this.queue.on('failed', async (job: Job, error: Error) => {
      await this.safeWrite(job, () =>
        this.taskService.markFailed({
          ...this.toInput(job),
          error: error?.message,
        }),
      );
    });
  }

  @Interval('task-mirror-reconcile', RECONCILE_INTERVAL_MS)
  async reconcile(): Promise<void> {
    try {
      // The job ids the broker still owns. Anything live in the ledger but not
      // here (older than the grace window) is an orphan and gets retired.
      const liveBullJobIds = await this.queue.getLiveJobIds();
      await this.taskService.reconcileOrphanedLiveTasks(
        liveBullJobIds,
        RECONCILE_GRACE_MS,
      );
    } catch (error) {
      this.logger.errorWithContext(
        userIntegrationContentTaskLogs.mirrorError.replace({
          jobId: 'reconcile',
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : '',
        {
          module: 'TaskMirrorService',
          method: 'reconcile',
          ...this.contextService.getLoggingContext(),
        },
      );
    }
  }

  // Normalizes a task-runner job into the service's input, stripping secret/injected
  // keys from the stored payload.
  private toInput(job: Job): UserIntegrationContentTaskSyncInput {
    const data = job.data || {};
    const payload: Record<string, any> = { ...data };
    for (const key of REDACTED_KEYS) {
      delete payload[key];
    }

    return {
      bullJobId: String(job.id),
      userId: data.userId,
      userIntegrationId: data.userIntegrationId ?? null,
      integrationDomain: data.integrationDomain ?? 'unknown',
      taskType: data.task?.type ?? 'unknown',
      attemptsMade: job.attemptsMade,
      payload,
    };
  }

  // A mirror write must never break the queue. Swallow and log; the reconcile
  // sweep and subsequent events are the safety net for anything missed.
  private async safeWrite(job: Job, fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
    } catch (error) {
      this.logger.errorWithContext(
        userIntegrationContentTaskLogs.mirrorError.replace({
          jobId: String(job.id),
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : '',
        {
          module: 'TaskMirrorService',
          method: 'safeWrite',
          ...this.contextService.getLoggingContext(),
          jobId: String(job.id),
        },
      );
    }
  }
}
