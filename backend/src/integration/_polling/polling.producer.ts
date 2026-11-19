/**
 * NOTE (Epic Ur41rC5J, Phase 1): the queue is now Hatchet via
 * TaskRunnerService; the Bull-specific detail below is historical until the
 * docs pass.
 *
 * ============================================================================
 * OVERVIEW
 * ============================================================================
 *
 * This file defines `PollingProducer`, the on-ramp to the Bull `task-runner`
 * queue. Anything that needs a task run comes through one of its three
 * methods: `PollingScheduler` calls `createInitialPollTask(integration)` for
 * the very first task of a sync, and `PollingProcessor` calls
 * `enqueueFollowUpTasks(jobData, tasks)` when a task's own result includes
 * more work, or `enqueueRetryTask(jobData, delayMs, reason)` after a
 * failure that should be retried instead of thrown. `PollingProducer` also
 * keeps an eye on the queue itself, independent of any single task: its
 * `onModuleInit()` method attaches listeners directly to the Bull `Queue`
 * for `'error'`, `'stalled'`, and `'failed'` events (a dropped Redis
 * connection, a stalled job, a worker that died mid-task), and reacts to
 * one specific failure mode via the `'duplicated'` event, where a finished
 * job's id doesn't get freed up the way it should, which would otherwise
 * silently stop that integration from ever syncing again.
 * `PollingProducer` never runs a task itself or touches saved content - it
 * only shapes and queues Bull jobs, and reacts to what the queue reports
 * back.
 *
 * ============================================================================
 * STEP BY STEP
 * ============================================================================
 *
 * 1. onModuleInit() - runs once at app boot (OnModuleInit lifecycle hook)
 *    Registers four Bull event listeners directly on the Queue instance:
 *      - 'error'   -> logs via pollingLogs.queueError
 *      - 'failed'  -> (job: Job, error: Error) - logs via pollingLogs.jobFailed
 *      - 'stalled' -> (job: Job) - logs via pollingLogs.jobStalled
 *      - 'duplicated' -> (jobId: string) - THE SELF-HEAL. Bull emits this
 *        whenever queue.add() is called with a jobId that already exists in
 *        Redis (silent no-op otherwise). Handler: look up the job
 *        (queue.getJob(jobId) -> Job | undefined), check its state
 *        (job.getState() -> 'completed'|'failed'|'active'|'waiting'|...). If
 *        it's still genuinely in-flight, leave it (expected dedup). If it's
 *        completed/failed but still occupying the id (removeOnComplete/
 *        removeOnFail didn't fire), call job.remove() and log via
 *        pollingLogs.duplicateJobCollisionFreed - see the long comment above
 *        this listener for the 2026-07-07 production incident this fixes.
 *    Then calls cleanFinishedJobs(0, 'startup') as a one-time sweep on boot,
 *    wrapped in its own try/catch (a failure here must not crash startup).
 *
 * 2. getQueueCounts(): Promise<JobCounts>
 *    Thin pass-through to queue.getJobCounts(). Called by PollingScheduler
 *    after each cycle purely for logging visibility.
 *
 * 3. cleanFinishedJobs(graceMs: number, reason: string):
 *    Promise<{ completedRemoved: number; failedRemoved: number }>
 *    Force-removes completed/failed jobs older than graceMs via
 *    queue.clean(graceMs, 'completed') / queue.clean(graceMs, 'failed') (run
 *    in parallel). Called with graceMs=0 once at startup (above) and with
 *    graceMs=5*60*1000 every 10 minutes by PollingScheduler.cleanupFinishedJobs
 *    - independent backstop that doesn't rely on the 'duplicated' handler
 *    ever firing.
 *
 * 4. createInitialPollTask(integration: UserIntegration): Promise<void>
 *    Called by PollingScheduler for each integration it decides is due.
 *      - Input: the full UserIntegration domain object (id, userId,
 *        integrationDomain, credentials, config, syncState,
 *        pollIntervalMinutes, ...).
 *      - Skips (logs, returns early) if integration.credentials is empty.
 *      - Builds initialTask = { type: 'start', payload: {} }.
 *      - jobId = generateJobId(integrationDomain, integration.id, initialTask)
 *        (see #6) - this is what makes Bull reject a second 'start' task for
 *        the same integration while one is already queued/running.
 *      - queue.add('run-integration-task', jobData, jobOptions) where
 *        jobData = { userIntegrationId, userId, integrationDomain,
 *        credentials, config, syncState, pollIntervalMinutes, task:
 *        initialTask, currentPriority: 1, retryCount: 0 } and jobOptions =
 *        { jobId, priority: 1, attempts: 3, backoff: { type: 'exponential',
 *        delay: 2000 } }. This exact jobData shape is what
 *        PollingProcessor.handleTask destructures out of job.data.
 *
 * 5. enqueueFollowUpTasks(jobData: any, tasks: BaseTask[]): Promise<void>
 *    Called by PollingProcessor when a task's result includes more tasks to
 *    run (e.g. crawler found more links). For each BaseTask in `tasks`:
 *      - nextPriority = min(jobData.currentPriority + 1, 10) - gradual
 *        priority degradation so fresh syncs keep an edge for a few
 *        generations, capped at 10.
 *      - jobId = generateJobId(jobData.integrationDomain,
 *        jobData.userIntegrationId, task)
 *      - queue.add('run-integration-task', { ...jobData, task, currentPriority:
 *        nextPriority, retryCount: 0 }, { jobId, priority: nextPriority,
 *        attempts: 3, backoff: {...} })
 *
 * 6. enqueueRetryTask(jobData: any, delayMs: number, reason?: string): Promise<void>
 *    Called by PollingProcessor's catch block when a failure is retryable.
 *    nextRetryCount = (jobData.retryCount || 0) + 1. Re-enqueues the SAME
 *    task (no jobId override this time - a delayed retry, not a dedup
 *    target) with { priority: jobData.currentPriority || 5, attempts: 1,
 *    delay: delayMs }.
 *
 * 7. generateJobId(integrationDomain, userIntegrationId, task: BaseTask): string
 *    (private) Format: `${domain}-${userIntegrationId}-${task.type}-${payloadHash}`,
 *    where payloadHash = simpleHash(JSON.stringify(task.payload || {})).
 *    Deterministic and content-derived - the same logical task always
 *    produces the same jobId, which is the whole dedup mechanism.
 *
 * 8. simpleHash(str: string): string
 *    (private) A basic 32-bit rolling hash, base36-encoded. Not
 *    cryptographic - only needs to be stable and cheap, not collision-proof.
 */

import { Injectable, OnModuleInit } from '@nestjs/common';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { UserIntegration } from '../../v1/user-integration/user-integration.service';
import {
  UserIntegrationContentTaskService,
  UserIntegrationContentTaskSyncInput,
} from '../../v1/user-integration-content-task/user-integration-content-task.service';
import { BaseTask } from '../_base/main';
import { pollingLogs } from './polling.log';
import { UnknownIntegrationDomainError } from './polling.error';
import { TaskRunnerJob, TaskRunnerService } from './task-runner.service';

// Job-data keys that hold secrets / runtime-injected blobs - never persist them
// to the task ledger (mirrors TaskMirrorService's redaction).
const REDACTED_TASK_PAYLOAD_KEYS = ['credentials', 'config', 'syncState'];

@Injectable()
export class PollingProducer implements OnModuleInit {
  constructor(
    private readonly taskRunner: TaskRunnerService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly taskService: UserIntegrationContentTaskService,
  ) {}

  /**
   * Producer-owned create + de-dup. Writes the `queued` ledger row FIRST; the
   * DB's partial unique index decides whether this is a new task (enqueue) or a
   * duplicate of one already live (skip). Returns true to enqueue, false to skip.
   * Fails OPEN: if the ledger write errors unexpectedly (not a dup), we still
   * enqueue so a DB hiccup can't halt polling (there is no broker-side dedup
   * backstop under Hatchet, so a fail-open can enqueue a duplicate).
   */
  private async reserveQueuedTask(
    jobData: any,
    jobId: string,
  ): Promise<boolean> {
    const payload: Record<string, any> = { ...jobData };
    for (const key of REDACTED_TASK_PAYLOAD_KEYS) {
      delete payload[key];
    }
    const input: UserIntegrationContentTaskSyncInput = {
      bullJobId: jobId,
      userId: jobData.userId,
      userIntegrationId: jobData.userIntegrationId ?? null,
      integrationDomain: jobData.integrationDomain ?? 'unknown',
      taskType: jobData.task?.type ?? 'unknown',
      attemptsMade: 0,
      payload,
    };
    try {
      return await this.taskService.createQueued(input);
    } catch (error) {
      this.logger.errorWithContext(
        `Task ledger reserve failed for ${jobId}; proceeding with enqueue (fail-open): ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack || '' : String(error),
        {
          module: 'PollingProducer',
          method: 'reserveQueuedTask',
          ...this.contextService.getLoggingContext(),
          jobId,
        },
      );
      return true;
    }
  }

  /**
   * Logs failed task attempts. Under Bull this also logged queue/Redis
   * errors and stalled jobs, ran the 'duplicated' jobId self-heal and a
   * startup cleanup sweep; Hatchet has no reused job ids, no stalled state
   * (a dead worker's task is re-run elsewhere) and manages its own retention,
   * so only the failed-attempt log remains.
   */
  onModuleInit(): void {
    const context = {
      module: 'PollingProducer',
      method: 'onModuleInit',
      ...this.contextService.getLoggingContext(),
    };

    this.taskRunner.on('failed', (job: TaskRunnerJob, error: Error) => {
      this.logger.errorWithContext(
        pollingLogs.jobFailed.replace({
          jobId: job.id,
          taskType: job.data?.task?.type || 'unknown',
          integrationId: job.data?.userIntegrationId || 'unknown',
          error: error?.message,
        }),
        error?.stack || '',
        { ...context, jobId: job.id },
      );
    });
  }

  /** Live snapshot of queued/running tasks. */
  async getQueueCounts(): Promise<{ waiting: number; active: number }> {
    return this.taskRunner.getJobCounts();
  }

  /**
   * Kept for PollingScheduler's cleanup cron. Under Bull this force-removed
   * finished jobs so their permanent jobIds could be reused; Hatchet manages
   * run retention itself and never blocks a new run on an old one's id, so
   * there is nothing to clean.
   */
  async cleanFinishedJobs(
    _graceMs: number,
    _reason: string,
  ): Promise<{ completedRemoved: number; failedRemoved: number }> {
    return { completedRemoved: 0, failedRemoved: 0 };
  }

  /**
   * Enqueues a normal `start` task for this integration (the scheduler's
   * timer path, and the on-demand "Sync now" endpoint - HWv2Byly). Returns
   * true if a task was queued, false if skipped (no credentials, or a live
   * `start` for this integration already exists).
   */
  async createInitialPollTask(integration: UserIntegration): Promise<boolean> {
    const context = {
      module: 'PollingProducer',
      method: 'createInitialPollTask',
      ...this.contextService.getLoggingContext(),
      integrationId: integration.id,
      domain: integration.integrationDomain,
    };

    this.logger.logWithContext(
      pollingLogs.taskCreationStarting.replace({
        integrationId: integration.id,
        domain: integration.integrationDomain,
      }),
      context,
    );

    // check if the integration has credentials
    // if not skip it and log it
    // this cannot happen in production
    // but can happen in dev when an OAuth integration is manually removed
    // and then added back in
    // since OAuth integrations cannot get new credentials from OAuth providers immediately
    if (
      !integration.credentials ||
      Object.keys(integration.credentials).length === 0
    ) {
      this.logger.warnWithContext(
        pollingLogs.taskCreationSkippedNoCreds.replace({
          integrationId: integration.id,
        }),
        context,
      );
      return false;
    }

    const initialTask = {
      type: 'start',
      payload: {},
    };

    // Never log credentials themselves - just confirm which fields are
    // present, useful for spotting a misconfigured/empty credentials object
    // without leaking secrets into logs.
    this.logger.debugWithContext(
      `Enqueuing 'start' task for ${integration.integrationDomain} (${integration.id}), credential keys: [${Object.keys(integration.credentials).join(', ')}]`,
      context,
    );

    const jobId = this.generateJobId(
      integration.integrationDomain,
      integration.id,
      initialTask,
    );

    const jobData = {
      userIntegrationId: integration.id,
      userId: integration.userId,
      integrationDomain: integration.integrationDomain,
      credentials: integration.credentials,
      config: integration.config,
      syncState: integration.syncState,
      pollIntervalMinutes: integration.pollIntervalMinutes,
      task: initialTask,
      currentPriority: 1, // Track priority for gradual degradation
      retryCount: 0,
    };

    // Producer-owned de-dup: reserve the ledger row first. If a live 'start'
    // already exists for this integration, skip the enqueue entirely (this is
    // the DB-enforced replacement for relying on Bull's jobId collision).
    if (!(await this.reserveQueuedTask(jobData, jobId))) {
      this.logger.logWithContext(
        `Skipped enqueue - a live '${initialTask.type}' task already exists for integration ${integration.id} (deduped)`,
        { ...context, jobId },
      );
      return false;
    }

    // Retries/backoff (3 attempts, exponential 2s) are set on the task
    // itself in TaskRunnerService.
    const job = await this.taskRunner.add(jobData, {
      jobId,
      priority: 1, // HIGHEST PRIORITY - fresh sync tasks go first
    });

    this.logger.logWithContext(
      pollingLogs.taskCreationComplete.replace({
        integrationId: integration.id,
        jobId: job.id,
      }),
      { ...context, jobId: job.id },
    );
    return true;
  }

  /**
   * User-triggered force re-sync (Trello eIoT1kGG). Enqueues the same kind of
   * `start` task as createInitialPollTask, but with forceRefetch set so every
   * plugin in the resulting chain ignores its own "already have this" skip
   * logic and re-pulls from source (see BaseIntegration.forceRefetch and each
   * integration's skip predicate). forceRefetch rides on job.data and
   * propagates to every follow-up task via the `...jobData` spread in
   * enqueueFollowUpTasks, so the whole chain re-pulls - not just this first
   * task. Reuses the exact jobData contract handleTask destructures, so there
   * is a single source of truth for that shape.
   *
   * Unlike createInitialPollTask this takes the integration already loaded
   * WITH credentials (the public readOne path redacts them) - the caller
   * (resync controller) does the ownership check then loads via
   * readOnePolling.
   */
  async createForcedPollTask(integration: UserIntegration): Promise<boolean> {
    const context = {
      module: 'PollingProducer',
      method: 'createForcedPollTask',
      ...this.contextService.getLoggingContext(),
      integrationId: integration.id,
      domain: integration.integrationDomain,
    };

    if (
      !integration.credentials ||
      Object.keys(integration.credentials).length === 0
    ) {
      this.logger.warnWithContext(
        pollingLogs.taskCreationSkippedNoCreds.replace({
          integrationId: integration.id,
        }),
        context,
      );
      return false;
    }

    const initialTask = {
      type: 'start',
      payload: {},
    };

    // `-force` suffix keeps this jobId distinct from a normal `start` that may
    // already be waiting/active for this integration, so Bull doesn't silently
    // drop the forced run as a duplicate.
    const jobId = this.generateJobId(
      integration.integrationDomain,
      integration.id,
      initialTask,
      true,
    );

    const jobData = {
      userIntegrationId: integration.id,
      userId: integration.userId,
      integrationDomain: integration.integrationDomain,
      credentials: integration.credentials,
      config: integration.config,
      syncState: integration.syncState,
      pollIntervalMinutes: integration.pollIntervalMinutes,
      task: initialTask,
      currentPriority: 1,
      retryCount: 0,
      // The whole point - threaded into __forceRefetch by the processor and
      // inherited by every follow-up task.
      forceRefetch: true,
    };

    // De-dup is on the `-force` jobId, so two force clicks while one is still
    // running collapse to one re-pull, but a force run is never blocked by a
    // normal 'start' (different key).
    if (!(await this.reserveQueuedTask(jobData, jobId))) {
      this.logger.logWithContext(
        `Skipped enqueue - a live forced '${initialTask.type}' task already exists for integration ${integration.id} (deduped)`,
        { ...context, jobId, forceRefetch: true },
      );
      return false;
    }

    const job = await this.taskRunner.add(jobData, {
      jobId,
      priority: 1,
    });

    this.logger.logWithContext(
      pollingLogs.taskCreationComplete.replace({
        integrationId: integration.id,
        jobId: job.id,
      }),
      { ...context, jobId: job.id, forceRefetch: true },
    );
    return true;
  }

  async enqueueFollowUpTasks(jobData: any, tasks: BaseTask[]): Promise<void> {
    const context = {
      module: 'PollingProducer',
      method: 'enqueueFollowUpTasks',
      ...this.contextService.getLoggingContext(),
      integrationId: jobData.userIntegrationId,
    };

    this.logger.logWithContext(
      pollingLogs.followUpTasksEnqueuing.replace({
        count: tasks.length,
        integrationId: jobData.userIntegrationId,
      }),
      context,
    );

    const jobIds: (string | number)[] = [];

    for (const task of tasks) {
      // Gradual priority degradation:
      // Each generation of tasks gets slightly lower priority
      // Priority 1 (start) -> 2 -> 3 -> 4 -> 5 -> ... -> 10 (max)
      // This allows fresh syncs to maintain advantage for several generations
      const currentPriority = jobData.currentPriority || 5;
      const nextPriority = Math.min(currentPriority + 1, 10); // Cap at 10

      // Generate unique jobId to prevent duplicate tasks. When this chain is
      // a forced re-sync, carry the `-force` suffix down to every child task
      // (jobData.forceRefetch rides along via the `...jobData` spread below)
      // so a forced download/crawl task can't silently collide with the same
      // task still in-flight from a normal poll and get dropped.
      const jobId = this.generateJobId(
        jobData.integrationDomain,
        jobData.userIntegrationId,
        task,
        Boolean(jobData.forceRefetch),
      );

      const childJobData = {
        ...jobData,
        task,
        currentPriority: nextPriority,
        retryCount: 0,
      };

      // Producer-owned de-dup: skip this follow-up if an identical one is
      // already live for this integration (DB-enforced, broker-agnostic).
      if (!(await this.reserveQueuedTask(childJobData, jobId))) {
        this.logger.logWithContext(
          `Skipped follow-up enqueue - a live '${task.type}' task already exists for integration ${jobData.userIntegrationId} (deduped)`,
          { ...context, jobId },
        );
        continue;
      }

      const job = await this.taskRunner.add(childJobData, {
        jobId,
        priority: nextPriority,
      });

      jobIds.push(job.id);
    }

    this.logger.logWithContext(
      pollingLogs.followUpTasksEnqueued.replace({ jobIds: jobIds.join(', ') }),
      context,
    );
  }

  async enqueueRetryTask(
    jobData: any,
    delayMs: number,
    reason?: string,
  ): Promise<void> {
    const context = {
      module: 'PollingProducer',
      method: 'enqueueRetryTask',
      ...this.contextService.getLoggingContext(),
      integrationId: jobData.userIntegrationId,
      taskType: jobData.task?.type,
      delayMs,
      reason,
    };

    const nextRetryCount = Number(jobData.retryCount || 0) + 1;

    // No jobId: a retry gets a fresh random id, as it got a fresh Bull id.
    await this.taskRunner.add(
      {
        ...jobData,
        retryCount: nextRetryCount,
      },
      {
        priority: Number(jobData.currentPriority || 5),
        delayMs: Math.max(0, delayMs),
      },
    );

    this.logger.logWithContext(
      `Retry task enqueued for integration ${jobData.userIntegrationId} (${jobData.task?.type}) with delay ${delayMs}ms`,
      context,
    );
  }

  /**
   * Generate a stable job ID for producer-side deduplication (the task ledger)
   * Format: {domain}-{integrationId}-{taskType}-{payloadHash}[-force]
   *
   * A forced re-sync (forceRefetch) appends a stable `-force` suffix so its
   * jobIds never collide with the equivalent NORMAL poll's jobIds - without
   * it, a forced `start` (payload `{}`) would share the exact id of a normal
   * `start` already waiting/active, and Bull's silent dedup would drop the
   * forced job entirely (the `duplicated` handler deliberately leaves
   * in-flight jobs alone). The suffix is intentionally stable rather than
   * per-run: two force clicks while one is still running SHOULD dedup to a
   * single re-pull, not stack two.
   */
  private generateJobId(
    integrationDomain: string,
    userIntegrationId: string,
    task: BaseTask,
    forceRefetch = false,
  ): string {
    // Create a stable hash of the payload
    const payloadString = JSON.stringify(task.payload || {});
    const payloadHash = this.simpleHash(payloadString);

    const suffix = forceRefetch ? '-force' : '';
    return `${integrationDomain}-${userIntegrationId}-${task.type}-${payloadHash}${suffix}`;
  }

  /**
   * Simple hash function for creating stable payload identifiers
   */
  private simpleHash(str: string): string {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = (hash << 5) - hash + char;
      hash = hash & hash; // Convert to 32bit integer
    }
    return Math.abs(hash).toString(36);
  }
}
