/**
 * ============================================================================
 * OVERVIEW
 * ============================================================================
 *
 * This file defines `ContentReconciliationService`, which owns the actual
 * create-vs-update-vs-delete decision for an integration's returned outputs,
 * and the cascade to OpenSearch/embeddings that follows each one.
 * `PollingService.saveOutput` does the batch-level bookkeeping (parent
 * lookup, filtering outputs without a stable id, wrapping failures as
 * `OutputSaveFailedError`) and then hands the whole batch to this class's
 * `reconcile()` in one call. Split out so each responsibility has its own
 * class with its own tests, the same "pull a self-contained decision out of
 * a god-method" move already used for `PollingProcessor`'s error
 * classification - see plans/user-integration-content-polymorphic.md.
 *
 * ============================================================================
 * STEP BY STEP
 * ============================================================================
 *
 * 1. reconcile(userIntegration, integrationVersion, outputsWithIds): Promise<{ savedCount: number }>
 *    Called once per PollingService.saveOutput() run, with the subset of
 *    that task's outputs that have a stable id (saveOutput's own
 *    responsibility to filter).
 *
 *    a. externalIds = outputsWithIds.map(o => o.id)
 *       latestByExternalId = await contentService.readLatestByExternalIds({
 *       userIntegrationId: userIntegration.id, externalIds }) - the current
 *       saved state (if any) for each id, fetched once for the whole batch.
 *
 *    b. For each output:
 *       - latest = latestByExternalId.get(output.id)
 *       - output.deleted === true -> handleDelete() (#2). No existing row ->
 *         no-op (already gone, or never existed - not an error either way).
 *       - Otherwise -> handleUpsert() (#3).
 *
 * 2. handleDelete(latest): soft-deletes an existing row and cascades the
 *    delete to OpenSearch and embedding chunks. Unconditional - a delete
 *    signal is never diffed against previous content, unlike an upsert.
 *      - await contentService.softDeleteOne(latest.id)
 *      - await openSearchContentService.deleteOne(latest.id) - own
 *        try/catch, logged and swallowed on failure (the Postgres soft-
 *        delete already succeeded and must not be undone by a search-index
 *        problem - same principle as the indexing failure handling below).
 *      - await embeddingIndexerService.deleteOne(latest) - same pattern.
 *
 * 3. handleUpsert(userIntegration, integrationVersion, output, latest):
 *    create a new row, or update an existing one in place - never both.
 *      - hasChanged = hasContentChanged(latest, output) (#5) - skip
 *        entirely (no-op) if latest exists and hasChanged is false.
 *      - { content, issues } = ensureValidContent(output.content, output.id)
 *        (#4).
 *      - latest exists -> contentService.updateOne({ id: latest.id,
 *        content, externalTimestamp, searchableText }) - same row id, so
 *        the OpenSearch doc and embedding chunks below get overwritten
 *        in place rather than leaving an orphaned previous version behind.
 *      - latest doesn't exist -> contentService.createOne({...}). A
 *        UserIntegrationContentDuplicateError here (lost a concurrent
 *        insert race on the same externalId) is caught and skipped via
 *        `continue` - benign, someone else already saved it. This phase
 *        deliberately does NOT retry as an update on a lost race - the
 *        loser's data isn't applied until the next poll cycle, same as
 *        before this change existed.
 *      - openSearchContentService.indexOne(saved) / embeddingIndexerService
 *        .indexOne(saved) - own try/catch each, logged and swallowed on
 *        failure, same as before.
 *
 *    Note on concurrency: two concurrent updates to the same existing row
 *    are plain UPDATEs with no arbitration - last-write-wins, no error, no
 *    log. Unlike the create path, there's no unique-index collision to
 *    detect a race with. Accepted for this phase, consistent with this
 *    codebase's existing "one bad item doesn't block others" risk
 *    tolerance - not adding optimistic locking here.
 *
 * 4. ensureValidContent(content, externalId) (private) - unchanged from
 *    PollingService's previous implementation. Guarantees every BaseContent
 *    field is present/correctly typed before a row is created or updated,
 *    backfilling a synthesized value and recording the field name in
 *    `issues` for any that are missing/wrong-typed. Not run for a delete
 *    output - there's no content to validate.
 *
 * 5. hasContentChanged(previous, next) (private) - unchanged from
 *    PollingService's previous implementation. false only if ALL of:
 *    previous exists, externalTimestamp matches, searchableText matches,
 *    and JSON.stringify(content) matches. Not run for a delete output - a
 *    delete signal is unconditional, never diffed against previous content.
 */

import { Injectable } from '@nestjs/common';

import {
  CustomLoggerService,
  LogContext,
} from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { UserIntegration } from '../../v1/user-integration/user-integration.service';
import {
  UserIntegrationContentService,
  UserIntegrationContent,
} from '../../v1/user-integration-content/user-integration-content.service';
import { OpenSearchContentService } from '../../v1/user-integration-content/opensearch-content.service';
import { EmbeddingIndexerService } from '../../v1/user-integration-embedding-config/embedding-indexer.service';
import { ContentChunkIndexerService } from '../../v1/search/chunking/content-chunk-indexer.service';
import { UserIntegrationContentDuplicateError } from '../../v1/user-integration-content/user-integration-content.error';

import { BaseContent, BaseTaskOutput } from '../_base/main';
import { pollingLogs } from './polling.log';

@Injectable()
export class ContentReconciliationService {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly contentService: UserIntegrationContentService,
    private readonly openSearchContentService: OpenSearchContentService,
    private readonly embeddingIndexerService: EmbeddingIndexerService,
    private readonly contentChunkIndexerService: ContentChunkIndexerService,
  ) {}

  async reconcile(
    userIntegration: UserIntegration,
    integrationVersion: string,
    outputsWithIds: BaseTaskOutput[],
  ): Promise<{ savedCount: number }> {
    const context = {
      module: 'ContentReconciliationService',
      method: 'reconcile',
      ...this.contextService.getLoggingContext(),
      userIntegrationId: userIntegration.id,
      integrationVersion,
    };

    const externalIds = outputsWithIds.map((output) => output.id);
    const latestByExternalId =
      await this.contentService.readLatestByExternalIds({
        userIntegrationId: userIntegration.id,
        externalIds,
      });

    // One line per output: what happened to it (created / updated /
    // unchanged / deleted / delete-noop / duplicate-skipped) and which content
    // row it maps to. With the jobId in the logging context this ties any
    // external id (URL, subtitle id, message id) to its task and content row.
    const logOutcome = (
      externalId: string,
      outcome: string,
      contentId?: string,
    ) =>
      this.logger.logWithContext(
        `Output ${externalId} -> ${outcome}${contentId ? ` (content ${contentId})` : ''}`,
        { ...context, externalId, outcome, contentId },
      );

    let savedCount = 0;
    for (const output of outputsWithIds) {
      const externalId = output.id;
      const latest = latestByExternalId.get(externalId);

      if (output.deleted === true) {
        if (!latest) {
          // Already gone, or never existed - not an error either way.
          logOutcome(externalId, 'delete-noop');
          continue;
        }
        await this.handleDelete(latest, context);
        logOutcome(externalId, 'deleted', latest.id);
        continue;
      }

      const saved = await this.handleUpsert(
        userIntegration,
        integrationVersion,
        output,
        latest,
        context,
      );
      if (saved) {
        savedCount++;
        logOutcome(externalId, latest ? 'updated' : 'created', saved.id);
      } else {
        logOutcome(
          externalId,
          latest ? 'unchanged' : 'duplicate-skipped',
          latest?.id,
        );
      }
    }

    return { savedCount };
  }

  private async handleDelete(
    latest: UserIntegrationContent,
    context: LogContext,
  ): Promise<void> {
    await this.contentService.softDeleteOne(latest.id);

    try {
      await this.openSearchContentService.deleteOne(latest.id);
    } catch (deleteError) {
      this.logger.warnWithContext(
        `Failed to delete content ${latest.id} from OpenSearch for user-integration ${latest.userIntegrationId} (Postgres soft-delete already succeeded): ${
          deleteError instanceof Error
            ? deleteError.message
            : String(deleteError)
        }`,
        context,
      );
    }

    try {
      await this.embeddingIndexerService.deleteOne(latest);
    } catch (embeddingError) {
      this.logger.warnWithContext(
        `Failed to delete embedding chunks for content ${latest.id} on user-integration ${latest.userIntegrationId}: ${
          embeddingError instanceof Error
            ? embeddingError.message
            : String(embeddingError)
        }`,
        context,
      );
    }

    try {
      await this.contentChunkIndexerService.deleteOne(latest);
    } catch (chunkError) {
      this.logger.warnWithContext(
        `Failed to delete BM25 content chunks for content ${latest.id} on user-integration ${latest.userIntegrationId}: ${
          chunkError instanceof Error ? chunkError.message : String(chunkError)
        }`,
        context,
      );
    }
  }

  private async handleUpsert(
    userIntegration: UserIntegration,
    integrationVersion: string,
    output: BaseTaskOutput,
    latest: UserIntegrationContent | undefined,
    context: LogContext,
  ): Promise<UserIntegrationContent | null> {
    const externalId = output.id;
    const hasChanged = this.hasContentChanged(latest, output);

    if (latest && !hasChanged) {
      return null;
    }

    const { content, issues } = this.ensureValidContent(
      output.content,
      externalId,
    );

    if (issues.length > 0) {
      this.logger.warnWithContext(
        pollingLogs.contentShapeFallbackApplied.replace({
          integrationId: userIntegration.id,
          externalId,
          fields: issues.join(', '),
        }),
        context,
      );
    }

    let saved: UserIntegrationContent;
    if (latest) {
      saved = await this.contentService.updateOne({
        id: latest.id,
        content,
        externalTimestamp: output.timestamp || null,
        searchableText: output.searchableText || '',
      });
    } else {
      try {
        saved = await this.contentService.createOne({
          userIntegrationId: userIntegration.id,
          userId: userIntegration.userId,
          integrationDomain: userIntegration.integrationDomain,
          integrationVersion,
          content,
          externalId: externalId || null,
          externalTimestamp: output.timestamp || null,
          searchableText: output.searchableText || '',
        });
      } catch (createError) {
        // Lost a concurrent insert race to another task - the DB-level
        // unique index did its job. Benign: someone else already saved
        // this exact content, so just move on instead of failing the
        // whole batch. Deliberately not retried as an update - see the
        // file-level doc comment's concurrency note.
        if (createError instanceof UserIntegrationContentDuplicateError) {
          return null;
        }
        throw createError;
      }
    }

    // Mirror into OpenSearch. A failure must not undo the Postgres
    // write that already succeeded, nor fail the rest of the batch - same
    // "one bad item doesn't block others" principle as the duplicate-key
    // handling above.
    try {
      await this.openSearchContentService.indexOne(saved);
    } catch (indexError) {
      this.logger.warnWithContext(
        pollingLogs.opensearchIndexingFailed.replace({
          integrationId: userIntegration.id,
          contentId: saved.id,
          error:
            indexError instanceof Error
              ? indexError.message
              : String(indexError),
        }),
        context,
      );
    }

    // Generate embeddings for every embedding_config attached to this
    // integration - see EmbeddingIndexerService.indexOne. Same "one bad
    // item doesn't block others" principle: an embedding failure (or no
    // configs attached at all, the common case) must not fail the Postgres
    // write or the rest of the batch.
    try {
      await this.embeddingIndexerService.indexOne(saved);
    } catch (embeddingError) {
      this.logger.warnWithContext(
        `Failed to generate embeddings for content ${saved.id} on user-integration ${userIntegration.id}: ${
          embeddingError instanceof Error
            ? embeddingError.message
            : String(embeddingError)
        }`,
        context,
      );
    }

    // BM25 chunk index (see the chunk-based search rearchitecture epic) -
    // same "one bad item doesn't block others" principle as the two
    // mirrors above. Not yet read by any live query path (search.service.ts
    // still queries the single-document content index) - populated ahead
    // of that switch so there's no backfill gap once it lands.
    try {
      await this.contentChunkIndexerService.indexOne(saved);
    } catch (chunkError) {
      this.logger.warnWithContext(
        `Failed to index BM25 content chunks for content ${saved.id} on user-integration ${userIntegration.id}: ${
          chunkError instanceof Error ? chunkError.message : String(chunkError)
        }`,
        context,
      );
    }

    return saved;
  }

  /**
   * Validate that an integration's output.content conforms to the BaseContent
   * contract (title/body/source all strings, metadata an object) before
   * it's persisted. Rather than dropping the item or failing the whole batch
   * ("one bad item shouldn't block others"), missing/invalid fields are
   * backfilled with a synthesized fallback and reported back so the caller
   * can log it. Not run for a delete output - there's no content to
   * validate.
   */
  private ensureValidContent(
    content: unknown,
    externalId: string,
  ): { content: BaseContent; issues: string[] } {
    const issues: string[] = [];
    const isNonEmptyString = (value: unknown): value is string =>
      typeof value === 'string' && value.trim() !== '';

    // An integration's output isn't trusted to match BaseContent: check
    // each field and fill in what's missing or the wrong type
    const safe: Partial<Record<keyof BaseContent, unknown>> =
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

    return { content: safe as BaseContent, issues };
  }

  /**
   * false only if a previous row exists and nothing meaningful differs
   * (externalTimestamp, searchableText, and the full content object are all
   * identical). Not run for a delete output - a delete signal is
   * unconditional, never diffed against previous content.
   */
  private hasContentChanged(
    previous: UserIntegrationContent | undefined,
    next: BaseTaskOutput,
  ): boolean {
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
