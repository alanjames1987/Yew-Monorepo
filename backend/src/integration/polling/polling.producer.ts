import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { UserIntegration } from '../../v1/user-integration/user-integration.service';
import { BaseTask } from '../_base/main';
import { pollingLogs } from './polling.log';
import { UnknownIntegrationDomainError } from './polling.error';

@Injectable()
export class PollingProducer {
  constructor(
    @InjectQueue('task-runner') private queue: Queue,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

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

    // Add a check here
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

    const initialTask = this.getInitialTask(integration.integrationDomain);

    await this.queue.add(
      'run-integration-task',
      {
        userIntegrationId: integration.id,
        userId: integration.userId,
        integrationDomain: integration.integrationDomain,
        credentials: integration.credentials,
        syncState: integration.syncState,
        pollIntervalMinutes: integration.pollIntervalMinutes,
        task: initialTask,
      },
      {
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
      }),
      context,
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

    for (const task of tasks) {
      await this.queue.add(
        'run-integration-task',
        {
          ...jobData,
          task,
        },
        {
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 2000,
          },
        },
      );
    }

    this.logger.logWithContext(pollingLogs.followUpTasksEnqueued, context);
  }

  private getInitialTask(integrationDomain: string): BaseTask {
    // Each integration type has a different starting task
    switch (integrationDomain) {
      case 'gmail':
        return { type: 'getEmailList', payload: { pageToken: null } };
      case 'hello-world':
        return { type: 'helloworld', payload: { sentence: '' } };
      // Add more integration types here
      default:
        throw new UnknownIntegrationDomainError(integrationDomain);
    }
  }
}
