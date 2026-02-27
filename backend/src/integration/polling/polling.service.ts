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
      // Persist any output with a stable ID (including non-200 outputs)
      const outputsWithIds = outputs.filter((output) => {
        return Boolean((output as any).id);
      });

      if (outputsWithIds.length === 0) {
        this.logger.logWithContext(pollingLogs.outputSavingComplete, context);
        return;
      }

      // Get all external IDs from outputs
      const externalIds = outputsWithIds.map((output) => {
        return (output as any).id;
      });

      const latestByExternalId =
        await this.contentService.readLatestByExternalIds({
          userIntegrationId,
          externalIds,
        });

      // Save new records and changed versions (same externalId) only
      let savedCount = 0;
      for (const output of outputsWithIds) {
        const externalId = (output as any).id;
        const latest = latestByExternalId.get(externalId);
        const hasChanged = this.hasContentChanged(latest, output as any);

        if (!latest || hasChanged) {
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

  private hasContentChanged(previous: any, next: any): boolean {
    if (!previous) {
      return true;
    }

    const previousTimestamp = previous.externalTimestamp
      ? new Date(previous.externalTimestamp).getTime()
      : null;
    const nextTimestamp = next.timestamp ? new Date(next.timestamp).getTime() : null;

    if (previousTimestamp !== nextTimestamp) {
      return true;
    }

    const previousSearchable = previous.searchableText || '';
    const nextSearchable = next.searchableText || '';
    if (previousSearchable !== nextSearchable) {
      return true;
    }

    const previousContent = JSON.stringify(previous.content || {});
    const nextContent = JSON.stringify(next.content || {});
    return previousContent !== nextContent;
  }
}
