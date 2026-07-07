import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Job, JobCounts, Queue } from 'bull';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { UserIntegration } from '../../v1/user-integration/user-integration.service';
import { BaseTask } from '../_base/main';
import { pollingLogs } from './polling.log';
import { UnknownIntegrationDomainError } from './polling.error';

@Injectable()
export class PollingProducer implements OnModuleInit {
  constructor(
    @InjectQueue('task-runner') private queue: Queue,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  /**
   * These listen at the Bull/Redis level, not the task level - a job-level
   * try/catch (in the scheduler or processor) only ever sees errors thrown
   * by OUR code. A dropped Redis connection, a worker process that dies
   * mid-task, or a job that silently stalls would otherwise never appear in
   * any of our logs at all.
   */
  onModuleInit(): void {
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
  }

  /** Live snapshot of what's actually sitting in Redis right now. */
  async getQueueCounts(): Promise<JobCounts> {
    return this.queue.getJobCounts();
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

    const job = await this.queue.add(
      'run-integration-task',
      {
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
      },
      {
        // Same content-derived jobId scheme as follow-up tasks (see
        // generateJobId) - Bull will reject a new 'start' task for this
        // integration while a prior one is still queued/running, until it
        // completes and its jobId is freed (see polling.module.ts cleanup).
        jobId,
        priority: 1, // HIGHEST PRIORITY - fresh sync tasks go first
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
      },
    );

    this.logger.logWithContext(
      pollingLogs.taskCreationComplete.replace({
        integrationId: integration.id,
        jobId: job.id,
      }),
      { ...context, jobId: job.id },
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

      // Generate unique jobId to prevent duplicate tasks
      const jobId = this.generateJobId(
        jobData.integrationDomain,
        jobData.userIntegrationId,
        task,
      );

      const job = await this.queue.add(
        'run-integration-task',
        {
          ...jobData,
          task,
          currentPriority: nextPriority,
          retryCount: 0,
        },
        {
          jobId, // Deduplication - Bull will reject if this jobId already exists
          priority: nextPriority,
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 2000,
          },
        },
      );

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
   * Format: {domain}-{integrationId}-{taskType}-{payloadHash}
   */
  private generateJobId(
    integrationDomain: string,
    userIntegrationId: string,
    task: BaseTask,
  ): string {
    // Create a stable hash of the payload
    const payloadString = JSON.stringify(task.payload || {});
    const payloadHash = this.simpleHash(payloadString);

    return `${integrationDomain}-${userIntegrationId}-${task.type}-${payloadHash}`;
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
