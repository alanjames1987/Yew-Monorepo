import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { INTEGRATIONS_ENABLED } from '../../common/config/secrets';

import {
  UserIntegrationService,
  UserIntegration,
} from '../../v1/user-integration/user-integration.service';
import { UserIntegrationSyncStatus } from '../../v1/user-integration/entities/user-integration.entity';

import { PollingProducer } from './polling.producer';
import { pollingLogs } from './polling.log';

@Injectable()
export class PollingScheduler {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly producer: PollingProducer,
    private readonly userIntegrationService: UserIntegrationService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async checkForDuePolls(): Promise<void> {
    console.log(INTEGRATIONS_ENABLED);

    // Early return if integrations are disabled (useful for development)
    if (!INTEGRATIONS_ENABLED) {
      return null;
    }

    const context = {
      module: 'PollingScheduler',
      method: 'checkForDuePolls',
      ...this.contextService.getLoggingContext(),
    };

    this.logger.logWithContext(pollingLogs.cycleStarting, context);

    try {
      const now = new Date();

      const { results } = await this.userIntegrationService.readMany({
        syncStatus: UserIntegrationSyncStatus.ACTIVE,
        nextSyncAtLte: now,
        limit: 100,
        includeCredentials: true,
      });

      this.logger.logWithContext(
        pollingLogs.integrationsDueForSync.replace({
          count: results.length,
        }),
        context,
      );

      for (const integration of results) {
        try {
          // Update nextSyncAt BEFORE creating task to prevent duplicate tasks
          const now = new Date();
          const nextSyncAt = new Date(
            now.getTime() + integration.pollIntervalMinutes * 60 * 1000,
          );

          await this.userIntegrationService.updateOne({
            id: integration.id,
            nextSyncAt,
          });

          // Now create the task
          await this.producer.createInitialPollTask(integration);
        } catch (error) {
          // Log error but continue processing other integrations
          this.logger.errorWithContext(
            pollingLogs.taskCreationFailed.replace({
              integrationId: integration.id,
              domain: integration.integrationDomain,
              error: error instanceof Error ? error.message : String(error),
            }),
            error instanceof Error ? error.stack || '' : String(error),
            {
              ...context,
              integrationId: integration.id,
              domain: integration.integrationDomain,
            },
          );
        }
      }

      this.logger.logWithContext(
        pollingLogs.cycleComplete.replace({
          count: results.length,
        }),
        context,
      );
    } catch (error) {
      this.logger.errorWithContext(
        pollingLogs.unexpectedError.replace({
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      // Don't rethrow - we want the cron to continue running
    }
  }
}
