import { Process, Processor } from '@nestjs/bull';
import { Job } from 'bull';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { INTEGRATIONS_ENABLED } from '../../common/config/secrets';
import { IntegrationLoaderService } from '../../common/integration-loader/integration-loader.service';
import { CredentialService } from '../../common/credential/credential.service';

import { PollingProducer } from './polling.producer';
import { UserIntegrationContentService } from '../../v1/user-integration-content/user-integration-content.service';
import { PollingService } from './polling.service';
import { UserIntegrationContentLookup } from './content-lookup';
import { pollingLogs } from './polling.log';
import {
  TaskExecutionFailedError,
  IntegrationNotFoundError,
} from './polling.error';

import { UserIntegrationService } from '../../v1/user-integration/user-integration.service';
import { UserIntegrationSyncStatus } from '../../v1/user-integration/entities/user-integration.entity';

@Processor('task-runner')
export class PollingProcessor {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly integrationLoaderService: IntegrationLoaderService,
    private readonly credentialService: CredentialService,
    private readonly pollingProducer: PollingProducer,
    private readonly pollingService: PollingService,
    private readonly userIntegrationContentService: UserIntegrationContentService,
    private readonly userIntegrationService: UserIntegrationService,
  ) {}

  @Process({ name: 'run-integration-task', concurrency: 10 })
  async handleTask(job: Job) {
    const {
      userIntegrationId,
      userId,
      integrationDomain,
      credentials,
      config,
      task,
      pollIntervalMinutes,
    } = job.data;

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

    // Hoisted so the finally block below can always shut it down -
    // integrations that hold a stateful connection (e.g. FTP) otherwise
    // leak that connection on every single task run, since getInstance()
    // creates a brand-new instance per job.
    let integration: any;

    try {
      // Load and instantiate the integration plugin
      this.logger.logWithContext(
        pollingLogs.integrationInitializeStarting.replace({
          integrationId: userIntegrationId,
        }),
        context,
      );

      const contentLookup = new UserIntegrationContentLookup(
        this.userIntegrationContentService,
        userIntegrationId,
      );

      const integrationInputCredentials = {
        ...(credentials || {}),
        __config: config || {},
      };

      // IntegrationLoaderService.getInstance() deliberately returns undefined
      // (+ logs its own warning) rather than throwing - that's the right
      // contract for its other caller (the OAuth callback, which wants a
      // friendly API error response, not an exception). Here we want the
      // opposite: a thrown error so it lands in the catch block below and
      // goes through the normal retry/reauth handling.
      integration = this.integrationLoaderService.getInstance(
        integrationDomain,
        integrationInputCredentials,
        contentLookup.exists,
        this.credentialService,
        userIntegrationId,
        this.logger,
        contentLookup.readStates,
      );

      if (!integration) {
        this.logger.errorWithContext(
          pollingLogs.integrationNotFound.replace({
            domain: integrationDomain,
          }),
          '',
          context,
        );
        throw new IntegrationNotFoundError(integrationDomain);
      }

      // Version of the integration that will produce this task's output -
      // stored on each content row so a future migration can target rows
      // by (domain, version) if that integration's output shape changes.
      const integrationVersion =
        this.integrationLoaderService.get(integrationDomain)?.manifest
          .version ?? 'unknown';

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
        await this.pollingService.saveOutput(
          userIntegrationId,
          userId,
          integrationDomain,
          integrationVersion,
          result.output,
        );
      }

      // Enqueue follow-up tasks
      if (result.tasks && result.tasks.length > 0) {
        await this.pollingProducer.enqueueFollowUpTasks(job.data, result.tasks);
      }

      // Update lastSyncAt (and nextSyncAt, for display) once this branch of
      // the task chain is done - either it produced output, or it's a
      // terminal task with no more follow-ups queued (genuinely caught up,
      // nothing new found). Only gating on output>0 left a fully-synced
      // integration with no new content permanently "due", since nothing
      // ever marked it synced.
      const isTerminalTask = !result.tasks || result.tasks.length === 0;
      if (result.output.length > 0 || isTerminalTask) {
        await this.pollingService.updateLastSyncAt(
          userIntegrationId,
          pollIntervalMinutes,
        );
      }

      return {
        outputCount: result.output.length,
        followUpTaskCount: result.tasks?.length || 0,
      };
    } catch (error) {
      const retryDelayMs = this.getRetryDelayMs(job.data, error);
      if (retryDelayMs !== null) {
        await this.pollingProducer.enqueueRetryTask(
          job.data,
          retryDelayMs,
          this.getRetryReason(error),
        );

        this.logger.logWithContext(
          `Retry scheduled for task ${task.type} on integration ${userIntegrationId} after ${retryDelayMs}ms`,
          {
            ...context,
            retryDelayMs,
            retryCount: Number(job.data?.retryCount || 0) + 1,
          },
        );

        return {
          outputCount: 0,
          followUpTaskCount: 0,
          retryScheduled: true,
          retryDelayMs,
        };
      }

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
    } finally {
      // Always release whatever the integration opened in initialize()
      // (e.g. FTP's connection) - independent instance per job means this
      // runs for every task, success or failure.
      if (integration) {
        try {
          await integration.shutdown();
        } catch (shutdownError) {
          this.logger.errorWithContext(
            pollingLogs.integrationShutdownFailed.replace({
              integrationId: userIntegrationId,
              error:
                shutdownError instanceof Error
                  ? shutdownError.message
                  : String(shutdownError),
            }),
            shutdownError instanceof Error
              ? shutdownError.stack || ''
              : String(shutdownError),
            context,
          );
        }
      }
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

  private getRetryDelayMs(jobData: any, error: any): number | null {
    if (!this.isRetryableError(error)) {
      return null;
    }

    const retryCount = Number(jobData?.retryCount || 0);
    const maxRetries = 5;
    if (retryCount >= maxRetries) {
      return null;
    }

    const retryAfterMs = this.getRetryAfterMs(error);
    const exponentialMs = Math.min(60000, Math.pow(2, retryCount) * 1000);
    const jitterMs = Math.floor(Math.random() * 500);
    const computedDelay = exponentialMs + jitterMs;

    if (retryAfterMs === null) {
      return computedDelay;
    }

    return Math.max(computedDelay, retryAfterMs);
  }

  private getRetryReason(error: any): string {
    return (
      error?.message ||
      error?.code ||
      error?.response?.status?.toString() ||
      'retryable error'
    );
  }

  private getRetryAfterMs(error: any): number | null {
    const raw = error?.response?.headers?.['retry-after'];
    if (!raw) {
      return null;
    }

    const asNumber = Number(raw);
    if (!Number.isNaN(asNumber)) {
      return Math.max(0, asNumber * 1000);
    }

    const asDate = new Date(raw);
    if (Number.isNaN(asDate.getTime())) {
      return null;
    }

    return Math.max(0, asDate.getTime() - Date.now());
  }

  private isRetryableError(error: any): boolean {
    const status = Number(error?.response?.status || error?.status || 0);
    const code = String(error?.code || '').toUpperCase();
    const message = String(error?.message || '').toLowerCase();

    if ([429, 503, 504].includes(status)) {
      return true;
    }

    if (
      code.includes('ETIMEDOUT') ||
      code.includes('ECONNRESET') ||
      code.includes('ENOTFOUND') ||
      code.includes('EAI_AGAIN')
    ) {
      return true;
    }

    return (
      message.includes('timeout') ||
      message.includes('connection reset') ||
      message.includes('temporary failure')
    );
  }
}
