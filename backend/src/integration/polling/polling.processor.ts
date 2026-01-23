import { Process, Processor } from '@nestjs/bull';
import { Job } from 'bull';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { INTEGRATIONS_ENABLED } from '../../common/config/secrets';

import { ContentExistenceChecker } from '../_base/main';

import { PollingLoader } from './polling.loader';
import { PollingProducer } from './polling.producer';
import { UserIntegrationContentService } from '../../v1/user-integration-content/user-integration-content.service';
import { PollingService } from './polling.service';
import { pollingLogs } from './polling.log';
import { TaskExecutionFailedError } from './polling.error';

import { UserIntegrationService } from '../../v1/user-integration/user-integration.service';
import { UserIntegrationSyncStatus } from '../../v1/user-integration/entities/user-integration.entity';

@Processor('task-runner')
export class PollingProcessor {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly loader: PollingLoader,
    private readonly producer: PollingProducer,
    private readonly service: PollingService,
    private readonly userIntegrationContentService: UserIntegrationContentService,
    private readonly userIntegrationService: UserIntegrationService,
  ) {}

  @Process({ name: 'run-integration-task', concurrency: 10 })
  async handleTask(job: Job) {
    const { userIntegrationId, userId, integrationDomain, credentials, task } =
      job.data;

    // Early return if integrations are disabled (useful for development)
    if (!INTEGRATIONS_ENABLED) {
      return null;
    }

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

        const { results } = await this.userIntegrationContentService.readMany({
          inExternalIds: externalIds,
        });

        const existingIds = new Set(results.map((r) => r.externalId));
        return existingIds;
      };

      const integration = this.loader.loadIntegrationInstance(
        integrationDomain,
        credentials,
        contentExists,
        userIntegrationId,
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

      // Update lastSyncAt to track when we last processed content
      // But do NOT update nextSyncAt - that's controlled by the scheduler
      if (result.output.length > 0) {
        await this.service.updateLastSyncAt(userIntegrationId);
      }

      return {
        outputCount: result.output.length,
        followUpTaskCount: result.tasks?.length || 0,
      };
    } catch (error) {
      // Check if this is a reauth-required error
      const isReauthError = this.isReauthRequiredError(error);

      if (isReauthError) {
        this.logger.logWithContext(
          'Integration requires re-authentication, updating status',
          {
            ...context,
            error: error instanceof Error ? error.message : String(error),
          },
        );

        try {
          // Update syncStatus to REAUTH_REQUIRED
          await this.userIntegrationService.updateOne({
            id: userIntegrationId,
            syncStatus: UserIntegrationSyncStatus.REAUTH_REQUIRED,
          });

          this.logger.logWithContext(
            'Successfully marked integration as requiring re-authentication',
            context,
          );
        } catch (updateError) {
          // Log but don't fail - the error will be thrown below anyway
          this.logger.errorWithContext(
            'Failed to update integration status to REAUTH_REQUIRED',
            updateError instanceof Error
              ? updateError.stack || ''
              : String(updateError),
            context,
          );
        }
      }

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

  /**
   * Check if an error indicates that the integration requires re-authentication
   */
  private isReauthRequiredError(error: any): boolean {
    return (
      error.message?.includes('invalid_grant') ||
      error.message?.includes('Token has been expired or revoked') ||
      error.response?.data?.error === 'invalid_grant' ||
      error.code === 401 ||
      error.response?.status === 401
    );
  }
}
