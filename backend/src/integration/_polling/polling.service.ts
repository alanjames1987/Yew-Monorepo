/**
 * ============================================================================
 * OVERVIEW
 * ============================================================================
 *
 * This file defines `PollingService`, which takes whatever an integration
 * plugin found while running a task and actually saves it.
 * `PollingProcessor` calls its `saveOutput(userIntegrationId,
 * integrationVersion, outputs)` method with the plugin's raw `output` array.
 * For each item in that array, `PollingService` first checks
 * `UserIntegrationContentService` for whether something's already been
 * saved for it and hasn't changed, skipping it if so. If it's new or
 * different, `PollingService` makes sure the content is in the right shape,
 * writes it via `UserIntegrationContentService.createOne(...)`, and then
 * tries to make it searchable through both `ElasticsearchContentService`
 * (full-text) and `EmbeddingIndexerService` (vector embeddings) - without
 * letting a failure in either of those last two calls undo the database
 * write that already succeeded. `PollingService.updateLastSyncAt(...)` is
 * also the only place in this directory that marks an integration as
 * caught up once a sync finishes, which is what makes it
 * stop showing up as "due" in `PollingScheduler`'s next `readManyPolling()` check.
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
 *       UserIntegrationService.readOne). userId and integrationDomain for
 *       every row saved in this call come from userIntegration, not from a
 *       parameter.
 *
 *    b. outputsWithIds = outputs.filter(o => Boolean(o.id)) - only outputs
 *       with a stable external id get persisted (id is BaseTaskOutput's
 *       idempotency key). Empty after filtering -> log + return early.
 *
 *    c. externalIds = outputsWithIds.map(o => o.id) -> string[]
 *       latestByExternalId = await contentService.readLatestByExternalIds({
 *       userIntegrationId, externalIds }) -> Map<string, UserIntegrationContent>
 *       - the current saved state (if any) for each id, fetched in one query.
 *
 *    d. For each output in outputsWithIds:
 *       - latest = latestByExternalId.get(output.id)
 *       - hasChanged = hasContentChanged(latest, output) (#4) - skip entirely
 *         (no-op) if latest exists and hasChanged is false.
 *       - { content, issues } = ensureValidContent(output.content, output.id)
 *         (#3) - content is always a valid BaseContent-shaped object after
 *         this, issues lists which fields were backfilled (logged via
 *         pollingLogs.contentShapeFallbackApplied if non-empty).
 *       - saved = await contentService.createOne({ userIntegrationId, userId,
 *         integrationDomain, integrationVersion, content, externalId:
 *         output.id || null, externalTimestamp: output.timestamp || null,
 *         searchableText: output.searchableText || '' }) -> UserIntegrationContent.
 *         A UserIntegrationContentDuplicateError here (lost a concurrent
 *         insert race on the same externalId) is caught and skipped via
 *         `continue` - benign, someone else already saved it. Any other
 *         error rethrows and fails the whole saveOutput call.
 *       - await elasticsearchContentService.indexOne(saved) - wrapped in its
 *         own try/catch; failure is logged
 *         (pollingLogs.elasticsearchIndexingFailed) and swallowed, since the
 *         Postgres write already succeeded and must not be undone by a
 *         search-index problem.
 *       - await embeddingIndexerService.indexOne(saved) - same pattern:
 *         own try/catch, logged and swallowed on failure. Looks up every
 *         embedding_config attached to this userIntegrationId and generates
 *         chunk embeddings for `saved` against each (see
 *         user-integration-embedding-config/embedding-indexer.service.ts).
 *
 *    e. Whole method wrapped in an outer try/catch: any error not already
 *       handled above logs pollingLogs.outputSavingFailed and rethrows as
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
 *
 * 3. ensureValidContent(content: any, externalId: string): { content: Record<string, any>; issues: string[] } (private)
 *    Guarantees every BaseContent field (title/body/source/metadata)
 *    is present and correctly typed before the row is saved, backfilling a
 *    synthesized value and recording the field name in `issues` for any that
 *    are missing/wrong-typed, rather than dropping the item or failing the
 *    batch (same "one bad item doesn't block others" principle as the rest
 *    of this file). Fallback chain: title <- externalId or 'Untitled'; body
 *    <- title; source <- '' (empty
 *    string is a valid deliberate value, e.g. hello-world - only backfilled
 *    if missing/wrong type entirely); metadata <- {}.
 *
 * 4. hasContentChanged(previous: any, next: any): boolean (private)
 *    false only if ALL of: previous exists, externalTimestamp matches,
 *    searchableText matches (string equality), and JSON.stringify(content)
 *    matches. true (meaning "save it") if previous is falsy or any of those
 *    differ.
 */

import { Injectable } from '@nestjs/common';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { UserIntegrationService } from '../../v1/user-integration/user-integration.service';
import {
  UserIntegrationContentService,
  UserIntegrationContent,
} from '../../v1/user-integration-content/user-integration-content.service';
import { ElasticsearchContentService } from '../../v1/user-integration-content/elasticsearch-content.service';
import { EmbeddingIndexerService } from '../../v1/user-integration-embedding-config/embedding-indexer.service';
import { UserIntegrationContentDuplicateError } from '../../v1/user-integration-content/user-integration-content.error';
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
    private readonly elasticsearchContentService: ElasticsearchContentService,
    private readonly embeddingIndexerService: EmbeddingIndexerService,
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
        id: userIntegrationId,
      });
      const userId = userIntegration.userId;
      const integrationDomain = userIntegration.integrationDomain;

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
          const { content, issues } = this.ensureValidContent(
            (output as any).content,
            externalId,
          );

          if (issues.length > 0) {
            this.logger.warnWithContext(
              pollingLogs.contentShapeFallbackApplied.replace({
                integrationId: userIntegrationId,
                externalId,
                fields: issues.join(', '),
              }),
              context,
            );
          }

          let saved: UserIntegrationContent;
          try {
            saved = await this.contentService.createOne({
              userIntegrationId,
              userId,
              integrationDomain,
              integrationVersion,
              content,
              externalId: externalId || null,
              externalTimestamp: (output as any).timestamp || null,
              searchableText: (output as any).searchableText || '',
            });
            savedCount++;
          } catch (createError) {
            // Lost a concurrent insert race to another task - the DB-level
            // unique index did its job. Benign: someone else already saved
            // this exact content, so just move on to the next output
            // instead of failing the whole batch.
            if (createError instanceof UserIntegrationContentDuplicateError) {
              continue;
            }
            throw createError;
          }

          // Mirror into Elasticsearch. An indexing failure must not fail
          // the Postgres write that already succeeded, nor the rest of the
          // batch - same "one bad item doesn't block others" principle as
          // the duplicate-key handling above. Log and move on.
          try {
            await this.elasticsearchContentService.indexOne(saved);
          } catch (indexError) {
            this.logger.warnWithContext(
              pollingLogs.elasticsearchIndexingFailed.replace({
                integrationId: userIntegrationId,
                contentId: saved.id,
                error:
                  indexError instanceof Error
                    ? indexError.message
                    : String(indexError),
              }),
              context,
            );
          }

          // Generate embeddings for every embedding_config attached to
          // this integration - see EmbeddingIndexerService.indexOne. Same
          // "one bad item doesn't block others" principle: an embedding
          // failure (or no configs attached at all, the common case)
          // must not fail the Postgres write or the rest of the batch.
          try {
            await this.embeddingIndexerService.indexOne(saved);
          } catch (embeddingError) {
            this.logger.warnWithContext(
              `Failed to generate embeddings for content ${saved.id} on user-integration ${userIntegrationId}: ${
                embeddingError instanceof Error
                  ? embeddingError.message
                  : String(embeddingError)
              }`,
              context,
            );
          }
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
      id: userIntegrationId,
    });

    await this.userIntegrationService.updateOne({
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

  /**
   * Validate that an integration's output.content conforms to the BaseContent
   * contract (title/body/source all strings, metadata an object) before
   * it's persisted. Rather than dropping the item or failing the whole batch
   * (matches the existing idempotency principle - "one failed item shouldn't
   * block others"), missing/invalid fields are backfilled with a synthesized
   * fallback and reported back so the caller can log it.
   */
  private ensureValidContent(
    content: any,
    externalId: string,
  ): { content: Record<string, any>; issues: string[] } {
    const issues: string[] = [];
    const isNonEmptyString = (value: any): value is string =>
      typeof value === 'string' && value.trim() !== '';

    const safe: Record<string, any> =
      content && typeof content === 'object' ? { ...content } : {};

    if (!isNonEmptyString(safe.title)) {
      safe.title = externalId || 'Untitled';
      issues.push('title');
    }

    if (!isNonEmptyString(safe.body)) {
      safe.body = safe.title;
      issues.push('body');
    }

    if (typeof safe.source !== 'string') {
      // Empty string is a valid, deliberate value (e.g. hello-world) - only
      // fall back when it's missing/wrong-typed entirely.
      safe.source = '';
      issues.push('source');
    }

    if (!safe.metadata || typeof safe.metadata !== 'object') {
      safe.metadata = {};
      issues.push('metadata');
    }

    return { content: safe, issues };
  }

  private hasContentChanged(previous: any, next: any): boolean {
    if (!previous) {
      return true;
    }

    const previousTimestamp = previous.externalTimestamp
      ? new Date(previous.externalTimestamp).getTime()
      : null;
    const nextTimestamp = next.timestamp
      ? new Date(next.timestamp).getTime()
      : null;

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
