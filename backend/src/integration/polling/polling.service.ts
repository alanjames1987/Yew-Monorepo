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
      // Filter to only successful outputs with external IDs
      const successfulOutputs = outputs.filter((output) => {
        return output.code === 200 && (output as any).id;
      });

      if (successfulOutputs.length === 0) {
        this.logger.logWithContext(pollingLogs.outputSavingComplete, context);
        return;
      }

      // Get all external IDs from outputs
      const externalIds = successfulOutputs.map((output) => {
        return (output as any).id;
      });

      // Check which ones already exist in the database (final race condition check)
      const { results } = await this.contentService.readMany({
        inUserIntegrationIds: [userIntegrationId],
        inExternalIds: externalIds,
      });

      const existingExternalIds = new Set(
        results.map((r) => {
          return r.externalId;
        }),
      );

      // Only save outputs that don't already exist
      let savedCount = 0;
      for (const output of successfulOutputs) {
        const externalId = (output as any).id;

        if (!existingExternalIds.has(externalId)) {
          await this.contentService.createOne({
            userIntegrationId,
            userId,
            integrationDomain,
            content: (output as any).content || {},
            externalId: externalId || null,
            externalTimestamp: (output as any).timestamp || null,
            searchableText: (output as any).searchableText || '',
          });
          savedCount++;
        }
      }

      this.logger.logWithContext(
        pollingLogs.outputSavingComplete.replace({
          count: savedCount,
        }),
        context,
      );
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

  async updateLastSyncAt(userIntegrationId: string): Promise<void> {
    const context = {
      module: 'PollingService',
      method: 'updateLastSyncAt',
      ...this.contextService.getLoggingContext(),
      userIntegrationId,
    };

    const now = new Date();

    await this.userIntegrationService.updateOne({
      id: userIntegrationId,
      lastSyncAt: now,
      syncStatus: UserIntegrationSyncStatus.ACTIVE,
    });

    this.logger.logWithContext(
      pollingLogs.syncCompleteMarked.replace({
        nextSyncAt: 'unchanged',
      }),
      context,
    );
  }
}
