import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Interval } from '@nestjs/schedule';
import { Job, Queue } from 'bull';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import {
  UserIntegrationContentTaskService,
  UserIntegrationContentTaskSyncInput,
} from '../../v1/user-integration-content-task/user-integration-content-task.service';

import { userIntegrationContentTaskLogs } from '../../v1/user-integration-content-task/user-integration-content-task.log';

// Keys in a Bull job's data that hold secrets or runtime-injected blobs - never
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
 * Mirrors the Bull `task-runner` lifecycle into Postgres (via UserIntegrationContentTaskService) so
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
    @InjectQueue('task-runner') private readonly queue: Queue,
    private readonly taskService: UserIntegrationContentTaskService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  onModuleInit(): void {
    // `waiting` passes only the jobId, so fetch the job to read its data. The
    // others pass the full job. Each handler is self-contained and swallowed by
    // safeWrite so a DB hiccup never propagates into the queue.
    this.queue.on('waiting', async (jobId: string) => {
      const job = await this.queue.getJob(jobId);
      if (job) {
        await this.safeWrite(job, () =>
          this.taskService.recordQueued(this.toInput(job)),
        );
      }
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

    this.queue.on('stalled', async (job: Job) => {
      await this.safeWrite(job, () =>
        this.taskService.markStalled(this.toInput(job)),
      );
    });
  }

  @Interval('task-mirror-reconcile', RECONCILE_INTERVAL_MS)
  async reconcile(): Promise<void> {
    try {
      // The job ids the broker still owns. Anything live in the ledger but not
      // here (older than the grace window) is an orphan and gets retired.
      const jobs = await this.queue.getJobs([
        'waiting',
        'active',
        'delayed',
        'paused',
      ]);
      const liveBullJobIds = jobs
        .filter((job): job is Job => Boolean(job && job.id != null))
        .map((job) => String(job.id));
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

  // Normalizes a Bull job into the service's input, stripping secret/injected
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
