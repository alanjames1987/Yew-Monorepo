import { Injectable } from '@nestjs/common';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { UserIntegrationService } from '../../v1/user-integration/user-integration.service';
import { UserIntegrationContentService } from '../../v1/user-integration-content/user-integration-content.service';
import { UserIntegrationSyncStatus } from '../../v1/user-integration/entities/user-integration.entity';

import { BaseTaskOutput } from '../_base/main';
import { pollingLogs } from './polling.log';
import { OutputSaveFailedError } from './polling.error';

@Injectable()
export class PollingService {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly userIntegrationService: UserIntegrationService,
    private readonly contentService: UserIntegrationContentService,
  ) {}

  async saveOutput(
    userIntegrationId: string,
    userId: string,
    integrationDomain: string,
    outputs: BaseTaskOutput[],
  ): Promise<void> {
    const context = {
      module: 'PollingService',
      method: 'saveOutput',
      ...this.contextService.getLoggingContext(),
      userIntegrationId,
      integrationDomain,
    };

    this.logger.logWithContext(
      pollingLogs.outputSavingStarting.replace({
        count: outputs.length,
        integrationId: userIntegrationId,
      }),
      context,
    );

    try {
      for (const output of outputs) {
        if (output.code === 200) {
          await this.contentService.createOne({
            userIntegrationId,
            userId,
            integrationDomain,
            content: { data: output.content, name: output.name },
            contentMetadata: {
              name: output.name,
            },
            externalId: (output as any).id || null,
            externalTimestamp: (output as any).timestamp || null,
          });
        }
      }

      this.logger.logWithContext(pollingLogs.outputSavingComplete, context);
    } catch (error) {
      this.logger.errorWithContext(
        pollingLogs.outputSavingFailed.replace({
          integrationId: userIntegrationId,
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw new OutputSaveFailedError(userIntegrationId, error as Error);
    }
  }

  async markSyncComplete(
    userIntegrationId: string,
    pollIntervalMinutes: number,
  ): Promise<void> {
    const context = {
      module: 'PollingService',
      method: 'markSyncComplete',
      ...this.contextService.getLoggingContext(),
      userIntegrationId,
    };

    this.logger.logWithContext(
      pollingLogs.syncCompleteMarking.replace({
        integrationId: userIntegrationId,
      }),
      context,
    );

    const now = new Date();
    const nextSyncAt = new Date(
      now.getTime() + pollIntervalMinutes * 60 * 1000,
    );

    await this.userIntegrationService.updateOne({
      id: userIntegrationId,
      lastSyncAt: now,
      nextSyncAt,
      syncStatus: UserIntegrationSyncStatus.ACTIVE,
    });

    this.logger.logWithContext(
      pollingLogs.syncCompleteMarked.replace({
        nextSyncAt: nextSyncAt.toISOString(),
      }),
      context,
    );
  }
}
