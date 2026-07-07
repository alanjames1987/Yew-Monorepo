import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { INTEGRATIONS_ENABLED } from '../../common/config/secrets';

import {
  UserIntegrationService,
  UserIntegration,
} from '../../v1/user-integration/user-integration.service';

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
      // Get all integrations due for polling (encapsulated query)
      const results = await this.userIntegrationService.readManyPolling();

      this.logger.logWithContext(
        pollingLogs.integrationsDueForSync.replace({
          count: results.length,
        }),
        context,
      );

      for (const integration of results) {
        try {
          // Deliberately no nextSyncAt pre-write here. Integrations are
          // selected by "hasn't actually completed a sync recently"
          // (lastSyncAt staleness - see readManyPolling), not a pre-committed
          // future timestamp. Re-queuing a 'start' task every cron tick for
          // an integration that's genuinely still in progress is intentional
          // and harmless (see PollingProducer.createInitialPollTask - start
          // tasks are allowed to queue without dedup for exactly this
          // reason); an integration only stops showing up here once
          // updateLastSyncAt() actually fires, which only happens on real
          // completion. Bumping a future timestamp eagerly, as before, made
          // permanently stuck integrations look on-schedule forever.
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
