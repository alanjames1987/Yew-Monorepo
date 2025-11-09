import { Process, Processor } from '@nestjs/bull';
import { Job } from 'bull';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { ContentExistenceChecker } from '../_base/main';

import { PollingLoader } from './polling.loader';
import { PollingProducer } from './polling.producer';
import { UserIntegrationContentService } from '../../v1/user-integration-content/user-integration-content.service';
import { PollingService } from './polling.service';
import { pollingLogs } from './polling.log';
import { TaskExecutionFailedError } from './polling.error';

@Processor('task-runner')
export class PollingProcessor {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly loader: PollingLoader,
    private readonly producer: PollingProducer,
    private readonly service: PollingService,
    private readonly userIntegrationContentService: UserIntegrationContentService,
  ) {}

  @Process('run-integration-task')
  async handleTask(job: Job) {
    const {
      userIntegrationId,
      userId,
      integrationDomain,
      credentials,
      pollIntervalMinutes,
      task,
    } = job.data;

    const context = {
      module: 'PollingProcessor',
      method: 'handleTask',
      ...this.contextService.getLoggingContext(),
      integrationId: userIntegrationId,
      taskType: task.type,
      jobId: job.id,
    };

    this.logger.logWithContext(
      pollingLogs.taskProcessingStarting.replace({
        taskType: task.type,
        integrationId: userIntegrationId,
      }),
      context,
    );

    try {
      // Load and instantiate the integration plugin
      this.logger.logWithContext(
        pollingLogs.integrationInitializeStarting.replace({
          integrationId: userIntegrationId,
        }),
        context,
      );

      const contentExists: ContentExistenceChecker = async (
        externalIds: string[],
      ): Promise<Set<string>> => {
        if (externalIds.length === 0) {
          return new Set<string>();
        }

        const { results } =
          await this.userIntegrationContentService.readMany({
            inExternalIds: externalIds,
          });

        const existingIds = new Set(results.map((r) => r.externalId));
        return existingIds;
      };

      const integration = this.loader.loadIntegrationInstance(
        integrationDomain,
        credentials,
        contentExists,
      );

      // Initialize if needed
      await integration.initialize();

      this.logger.logWithContext(
        pollingLogs.integrationInitializeComplete,
        context,
      );

      // Run the task
      const result = await integration.runTask(task);

      this.logger.logWithContext(
        pollingLogs.taskProcessingComplete.replace({
          taskType: task.type,
          outputCount: result.output.length,
          taskCount: result.tasks?.length || 0,
        }),
        context,
      );

      // Save output to database
      if (result.output.length > 0) {
        await this.service.saveOutput(
          userIntegrationId,
          userId,
          integrationDomain,
          result.output,
        );
      }

      // Enqueue follow-up tasks
      if (result.tasks && result.tasks.length > 0) {
        await this.producer.enqueueFollowUpTasks(job.data, result.tasks);
      }

      // If no more tasks in queue for this integration, mark sync complete
      // Note: This is simplified - in production you'd want to track this more carefully
      if (!result.tasks || result.tasks.length === 0) {
        await this.service.markSyncComplete(
          userIntegrationId,
          pollIntervalMinutes,
        );
      }

      return {
        outputCount: result.output.length,
        followUpTaskCount: result.tasks?.length || 0,
      };
    } catch (error) {
      this.logger.errorWithContext(
        pollingLogs.taskProcessingFailed.replace({
          taskType: task.type,
          integrationId: userIntegrationId,
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );

      throw new TaskExecutionFailedError(
        task.type,
        userIntegrationId,
        error as Error,
      );
    }
  }
}
