/**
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
import { InjectQueue } from '@nestjs/bull';
import { Job, JobCounts, Queue } from 'bull';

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

// Job-data keys that hold secrets / runtime-injected blobs - never persist them
// to the task ledger (mirrors TaskMirrorService's redaction).
const REDACTED_TASK_PAYLOAD_KEYS = ['credentials', 'config', 'syncState'];

@Injectable()
export class PollingProducer implements OnModuleInit {
  constructor(
    @InjectQueue('task-runner') private queue: Queue,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly taskService: UserIntegrationContentTaskService,
  ) {}

  /**
   * Producer-owned create + de-dup. Writes the `queued` ledger row FIRST; the
   * DB's partial unique index decides whether this is a new task (enqueue) or a
   * duplicate of one already live (skip). Returns true to enqueue, false to skip.
   * Fails OPEN: if the ledger write errors unexpectedly (not a dup), we still
   * enqueue so a DB hiccup can't halt polling - Bull's jobId dedup is the backstop.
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
   * These listen at the Bull/Redis level, not the task level - a job-level
   * try/catch (in the scheduler or processor) only ever sees errors thrown
   * by OUR code. A dropped Redis connection, a worker process that dies
   * mid-task, or a job that silently stalls would otherwise never appear in
   * any of our logs at all.
   */
  async onModuleInit(): Promise<void> {
    const context = {
      module: 'PollingProducer',
      method: 'onModuleInit',
      ...this.contextService.getLoggingContext(),
    };

    this.queue.on('error', (error: Error) => {
      this.logger.errorWithContext(
        pollingLogs.queueError.replace({ error: error.message }),
        error.stack || '',
        context,
      );
    });

    this.queue.on('failed', (job: Job, error: Error) => {
      this.logger.errorWithContext(
        pollingLogs.jobFailed.replace({
          jobId: job.id,
          taskType: job.data?.task?.type || 'unknown',
          integrationId: job.data?.userIntegrationId || 'unknown',
          error: error.message,
        }),
        error.stack || '',
        { ...context, jobId: job.id },
      );
    });

    this.queue.on('stalled', (job: Job) => {
      this.logger.warnWithContext(
        pollingLogs.jobStalled.replace({
          jobId: job.id,
          integrationId: job.data?.userIntegrationId || 'unknown',
        }),
        { ...context, jobId: job.id },
      );
    });

    // Bull silently no-ops queue.add() when the custom jobId we pass already
    // exists in Redis (see addJob-6.lua) - no error, no new job, it just
    // hands back the existing job's id. Content-derived jobIds (see
    // generateJobId below) are permanent and reused every time the same
    // task would recur (e.g. every cron cycle for a 'start' task), so if
    // removeOnComplete/removeOnFail ever fail to actually free a finished
    // job's id - a misconfiguration, a bad deploy, whatever - that id is
    // stuck forever and this integration silently stops syncing, with
    // nothing in the logs to say so. This is exactly what happened in
    // production on 2026-07-07. React to the 'duplicated' event Bull emits
    // on every such collision and self-heal: if the job blocking the id has
    // already reached a terminal state, remove it so the next attempt (next
    // cron tick) succeeds instead of colliding again.
    this.queue.on('duplicated', async (jobId: string) => {
      const job = await this.queue.getJob(jobId);
      if (!job) {
        return;
      }

      const state = await job.getState();
      if (state !== 'completed' && state !== 'failed') {
        // A genuine, working dedup hit (e.g. the same download task queued
        // twice while the first is still waiting/active) - expected and
        // desired, leave it alone.
        return;
      }

      await job.remove();
      this.logger.warnWithContext(
        pollingLogs.duplicateJobCollisionFreed.replace({ jobId, state }),
        { ...context, jobId },
      );
    });

    // Belt-and-suspenders for the same failure mode: even without a
    // collision ever occurring (e.g. an integration nobody's actively
    // re-polling), a stuck finished job should never survive a restart.
    // grace=0 removes anything currently sitting there, since nothing
    // should still legitimately be "freshly completed" at the moment the
    // app boots.
    try {
      await this.cleanFinishedJobs(0, 'startup');
    } catch (error) {
      this.logger.errorWithContext(
        pollingLogs.queueError.replace({
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
    }
  }

  /** Live snapshot of what's actually sitting in Redis right now. */
  async getQueueCounts(): Promise<JobCounts> {
    return this.queue.getJobCounts();
  }

  /**
   * Force-removes completed/failed jobs older than graceMs, independent of
   * removeOnComplete/removeOnFail. Called once at startup (grace=0) and on
   * a recurring cron (see PollingScheduler) as a backstop that doesn't rely
   * on the 'duplicated' collision handler above ever firing.
   */
  async cleanFinishedJobs(
    graceMs: number,
    reason: string,
  ): Promise<{ completedRemoved: number; failedRemoved: number }> {
    const context = {
      module: 'PollingProducer',
      method: 'cleanFinishedJobs',
      ...this.contextService.getLoggingContext(),
    };

    const [completedRemoved, failedRemoved] = await Promise.all([
      this.queue.clean(graceMs, 'completed'),
      this.queue.clean(graceMs, 'failed'),
    ]);

    this.logger.logWithContext(
      pollingLogs.queueCleanupSweepComplete.replace({
        reason,
        completedRemoved: completedRemoved.length,
        failedRemoved: failedRemoved.length,
        graceMs,
      }),
      context,
    );

    return {
      completedRemoved: completedRemoved.length,
      failedRemoved: failedRemoved.length,
    };
  }

  async createInitialPollTask(integration: UserIntegration): Promise<void> {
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
      return;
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
      return;
    }

    const job = await this.queue.add('run-integration-task', jobData, {
      // jobId kept as a secondary backstop (and for the duplicated/cleanup
      // self-heal), but the authoritative de-dup is now the ledger reserve above.
      jobId,
      priority: 1, // HIGHEST PRIORITY - fresh sync tasks go first
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
    });

    this.logger.logWithContext(
      pollingLogs.taskCreationComplete.replace({
        integrationId: integration.id,
        jobId: job.id,
      }),
      { ...context, jobId: job.id },
    );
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
  async createForcedPollTask(integration: UserIntegration): Promise<void> {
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
      return;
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
      return;
    }

    const job = await this.queue.add('run-integration-task', jobData, {
      jobId,
      priority: 1,
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
    });

    this.logger.logWithContext(
      pollingLogs.taskCreationComplete.replace({
        integrationId: integration.id,
        jobId: job.id,
      }),
      { ...context, jobId: job.id, forceRefetch: true },
    );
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

      const job = await this.queue.add('run-integration-task', childJobData, {
        jobId, // secondary backstop; the ledger reserve above is authoritative
        priority: nextPriority,
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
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

    await this.queue.add(
      'run-integration-task',
      {
        ...jobData,
        retryCount: nextRetryCount,
      },
      {
        priority: Number(jobData.currentPriority || 5),
        attempts: 1,
        delay: Math.max(0, delayMs),
      },
    );

    this.logger.logWithContext(
      `Retry task enqueued for integration ${jobData.userIntegrationId} (${jobData.task?.type}) with delay ${delayMs}ms`,
      context,
    );
  }

  /**
   * Generate a unique job ID for Bull deduplication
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
