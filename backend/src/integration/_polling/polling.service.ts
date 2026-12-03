/**
 * ============================================================================
 * OVERVIEW
 * ============================================================================
 *
 * This file defines `PollingService`, which takes whatever an integration
 * plugin found while running a task and gets it saved. `PollingProcessor`
 * calls its `saveOutput(userIntegrationId, integrationVersion, outputs)`
 * method with the plugin's raw `output` array. `PollingService` itself only
 * does batch-level bookkeeping - looking up the parent `user_integration`
 * row once per batch, filtering out outputs with no stable id, and wrapping
 * any failure as `OutputSaveFailedError` - then hands the whole filtered
 * batch to `ContentReconciliationService.reconcile()`, which owns the actual
 * create-vs-update-vs-delete decision per output and the OpenSearch/
 * embedding cascade that follows each one. See content-reconciliation.service.ts
 * for that part. `PollingService.updateLastSyncAt(...)` is also the only
 * place in this directory that marks an integration as caught up once a sync
 * finishes, which is what makes it stop showing up as "due" in
 * `PollingScheduler`'s next `readManyPolling()` check.
 *
 * ============================================================================
 * STEP BY STEP
 * ============================================================================
 *
 * 1. saveOutput(userIntegrationId: string, integrationVersion: string, outputs: BaseTaskOutput[]): Promise<void>
 *    Called once per PollingProcessor.handleTask() run, with that task's
 *    full output array.
 *
 *    a. Parent lookup (once per batch, not once per row - see
 *       plans/advanced-search-vector-embeddings.md and
 *       docs/docs/backend/data-storage/entity.md "Denormalizing Ancestor
 *       Ids"): userIntegration = await userIntegrationService.readOne({ id:
 *       userIntegrationId }) -> UserIntegration. No `user` field passed -
 *       this is the internal/polling access path, unscoped by design (see
 *       UserIntegrationService.readOne).
 *
 *    b. outputsWithIds = outputs.filter(o => Boolean(o.id)) - only outputs
 *       with a stable external id get persisted (id is BaseTaskOutput's
 *       idempotency key, and the only thing a delete output needs to find
 *       the row to remove). Empty after filtering -> log + return early.
 *
 *    c. { savedCount } = await contentReconciliationService.reconcile(
 *       userIntegration, integrationVersion, outputsWithIds).
 *
 *    d. Whole method wrapped in an outer try/catch: any error not already
 *       handled inside reconcile() (e.g. a non-duplicate-key Postgres
 *       failure) logs pollingLogs.outputSavingFailed and rethrows as
 *       OutputSaveFailedError(userIntegrationId, error).
 *
 * 2. updateLastSyncAt(userIntegrationId: string, pollIntervalMinutes: number): Promise<void>
 *    Called by PollingProcessor after a task run that either produced output
 *    or was terminal (no follow-up tasks queued).
 *      - now = new Date(); nextSyncAt = now + pollIntervalMinutes minutes
 *        (purely for display - PollingScheduler's readManyPolling query
 *        never reads nextSyncAt, only lastSyncAt).
 *      - await userIntegrationService.updateOne({ id: userIntegrationId,
 *        lastSyncAt: now, nextSyncAt, syncStatus: UserIntegrationSyncStatus.ACTIVE })
 *
 * 2a. updateSyncState(userIntegrationId: string, syncState: Record<string, any>): Promise<void>
 *    Called by PollingProcessor when a task's result carries `syncState`
 *    (e.g. Google Calendar's sync token), after that result's output has
 *    been saved - so a crash between the two can only ever re-fetch data,
 *    never skip it.
 *      - current = (await userIntegrationService.readOne({ id })).syncState -
 *        read fresh rather than trusting the job's snapshot, which was taken
 *        when the chain's start task was enqueued.
 *      - merged = { ...current, ...syncState } (shallow; a key set to null
 *        stays null, which is how an integration clears it).
 *      - await userIntegrationService.updateOne({ id, syncState: merged })
 */

import { Injectable } from '@nestjs/common';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { UserIntegrationService } from '../../v1/user-integration/user-integration.service';
import { UserIntegrationSyncStatus } from '../../v1/user-integration/entities/user-integration.entity';

import { BaseTaskOutput } from '../_base/main';
import { ContentReconciliationService } from './content-reconciliation.service';
import { pollingLogs } from './polling.log';
import { OutputSaveFailedError } from './polling.error';
import { systemCaller } from '../../common/permission/caller';

@Injectable()
export class PollingService {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly userIntegrationService: UserIntegrationService,
    private readonly contentReconciliationService: ContentReconciliationService,
  ) {}

  async saveOutput(
    userIntegrationId: string,
    integrationVersion: string,
    outputs: BaseTaskOutput[],
  ): Promise<void> {
    const context = {
      module: 'PollingService',
      method: 'saveOutput',
      ...this.contextService.getLoggingContext(),
      userIntegrationId,
      integrationVersion,
    };

    this.logger.logWithContext(
      pollingLogs.outputSavingStarting.replace({
        count: outputs.length,
        integrationId: userIntegrationId,
      }),
      context,
    );

    try {
      // Parent lookup, once per batch rather than once per row - every
      // content row's userId/integrationDomain is denormalized from its
      // immediate parent (user_integration), read fresh here rather than
      // trusted from whatever was true when the job was enqueued. No
      // `user` passed - this is the internal/polling access path, not a
      // user-scoped request (see UserIntegrationService.readOne).
      const userIntegration = await this.userIntegrationService.readOne({
        caller: systemCaller('the poller'),
        id: userIntegrationId,
      });

      // Persist/reconcile any output with a stable ID (including non-200
      // outputs, and including delete outputs - id is the only thing a
      // delete needs to find the row to remove).
      const outputsWithIds = outputs.filter((output) => {
        return Boolean((output as any).id);
      });

      if (outputsWithIds.length === 0) {
        this.logger.logWithContext(pollingLogs.outputSavingComplete, context);
        return;
      }

      const { savedCount } = await this.contentReconciliationService.reconcile(
        userIntegration,
        integrationVersion,
        outputsWithIds,
      );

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

  async updateLastSyncAt(
    userIntegrationId: string,
    pollIntervalMinutes: number,
  ): Promise<void> {
    const context = {
      module: 'PollingService',
      method: 'updateLastSyncAt',
      ...this.contextService.getLoggingContext(),
      userIntegrationId,
    };

    const now = new Date();
    // Keep nextSyncAt meaningful for display (frontend "Next sync"/Overdue) -
    // the scheduler itself never reads it (see readManyPolling), so this is
    // purely so the field reflects reality instead of freezing at whatever
    // it was set to at creation time.
    const nextSyncAt = new Date(now.getTime() + pollIntervalMinutes * 60000);

    await this.userIntegrationService.updateOne({
      caller: systemCaller('the poller'),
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

  /**
   * Merge an integration's returned syncState keys into
   * user_integration.sync_state. Reads the current value fresh - the job's
   * own copy is a snapshot from when the chain's start task was enqueued.
   */
  async updateSyncState(
    userIntegrationId: string,
    syncState: Record<string, any>,
  ): Promise<void> {
    const context = {
      module: 'PollingService',
      method: 'updateSyncState',
      ...this.contextService.getLoggingContext(),
      userIntegrationId,
    };

    const userIntegration = await this.userIntegrationService.readOne({
      caller: systemCaller('the poller'),
      id: userIntegrationId,
    });

    await this.userIntegrationService.updateOne({
      caller: systemCaller('the poller'),
      id: userIntegrationId,
      syncState: { ...(userIntegration.syncState || {}), ...syncState },
    });

    this.logger.logWithContext(
      pollingLogs.syncStateUpdated.replace({
        integrationId: userIntegrationId,
        keys: Object.keys(syncState).join(', '),
      }),
      context,
    );
  }
}
