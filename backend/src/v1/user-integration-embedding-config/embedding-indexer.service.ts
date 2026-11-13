import { Injectable } from '@nestjs/common';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import {
  UserIntegrationContentService,
  UserIntegrationContent,
} from '../user-integration-content/user-integration-content.service';

import { EmbeddingOpenSearchService } from '../embedding-config/embedding-opensearch.service';
import { EmbeddingChunkDocument } from '../embedding-config/embedding-opensearch.service';
import { buildEmbeddings } from '../embedding-config/providers/build-embeddings';
import { chunkText } from '../embedding-config/chunk';

import {
  UserIntegrationEmbeddingConfigService,
  AttachedEmbeddingConfig,
} from './user-integration-embedding-config.service';

const DEFAULT_CHUNK_SIZE = 2000;
const DEFAULT_CHUNK_OVERLAP = 200;

// Found via the first real tuning-loop run (lab/alan/search-tuning/
// subjective-eval-2026-11-01.md), not theoretical: a query for "refund"
// ranked two single-word email bodies ("unsubscribe", 11 chars; "feech",
// 5 chars) ahead of a genuinely relevant 832-char refund email, purely
// because a near-empty chunk's embedding has almost nothing to
// differentiate it and can score deceptively high cosine similarity
// against a short query - a known embedding-model artifact, not a real
// semantic match. Skipping embedding below this floor doesn't affect
// BM25/text discoverability at all (title/body/searchableText are
// indexed unconditionally elsewhere) - it only keeps near-content-free
// text out of the vector candidate pool it would otherwise pollute.
//
// 20 was the first guess and proved too low: the 300-query Round 2 run
// (same file) found "Sign in to open-assistant.io" (103 chars) and
// several other short transactional-link emails dominating unrelated
// short queries ("help", "login", "subscription", "welcome") the same
// way. Re-derived empirically against this corpus's real body-length
// distribution (percentile_cont over all of this user's content):
// p1=34, p5=141.65, p10=307, p25=625 chars. 120 sits just above every
// confirmed-noise example found so far (<=103 chars) while a spot sample
// of 100-250-char content showed genuine short personal correspondence
// ("Re: Papa" 179, "Hi Alan" 170, "Re: Code Sample" 158) starting to
// outweigh noise above ~130 - going much higher than 120 would start
// trading away real content, not just noise, for a bigger catch rate.
// This is a judgment call against one corpus sample, not a provable
// optimum - revisit if a future round finds noise above 120 slipping
// through, or real short content below it getting wrongly excluded.
//
// Does NOT address template-crowding (the same round's other finding -
// "New Appointment with a provider" at 215 chars, "Check In For Your
// Upcoming Visit" at 235 chars - both well above any sane length floor,
// genuinely content-bearing per-instance, just recurring too often) -
// that's a different mechanism, handled separately by the per-template
// cap in EmbeddingOpenSearchService.searchVector() below.
const MIN_EMBEDDABLE_BODY_LENGTH = 120;

@Injectable()
export class EmbeddingIndexerService {
  constructor(
    private readonly userIntegrationEmbeddingConfigService: UserIntegrationEmbeddingConfigService,
    private readonly embeddingOpenSearchService: EmbeddingOpenSearchService,
    private readonly userIntegrationContentService: UserIntegrationContentService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  /**
   * Step 2-3 of the indexing flow: look up every embedding_config
   * attached to this content's userIntegrationId, and for each, chunk +
   * embed + write. Mirrors OpenSearchContentService.indexOne's call
   * site in PollingService.saveOutput - see
   * plans/advanced-search-vector-embeddings.md "Indexing flow". One
   * config failing (bad credentials, provider outage) must not block the
   * others, same "one bad item doesn't block others" principle already
   * used for the plain-text ES mirror.
   */
  async indexOne(content: UserIntegrationContent): Promise<void> {
    const attached =
      await this.userIntegrationEmbeddingConfigService.readManyAttached(
        content.userIntegrationId,
      );

    for (const attachment of attached) {
      try {
        await this.embedContentForConfig(content, attachment);
      } catch (error) {
        this.logger.warnWithContext(
          `Failed to embed content ${content.id} against embedding config ${attachment.embeddingConfig.id}: ${
            error instanceof Error ? error.message : String(error)
          }`,
          {
            module: 'EmbeddingIndexerService',
            method: 'indexOne',
            ...this.contextService.getLoggingContext(),
            contentId: content.id,
            embeddingConfigId: attachment.embeddingConfig.id,
          },
        );
      }
    }
  }

  /**
   * Delete a content row's embedding chunks across every embedding_config
   * attached to its userIntegrationId - the embedding-side half of soft-
   * deleting a content row (see OpenSearchContentService.deleteOne for
   * the plain-text half). One config failing must not block the others,
   * same principle as indexOne.
   */
  async deleteOne(content: UserIntegrationContent): Promise<void> {
    const attached =
      await this.userIntegrationEmbeddingConfigService.readManyAttached(
        content.userIntegrationId,
      );

    for (const attachment of attached) {
      try {
        await this.embeddingOpenSearchService.deleteChunksByContentId(
          attachment.embeddingConfig.id,
          content.id,
        );
      } catch (error) {
        this.logger.warnWithContext(
          `Failed to delete embedding chunks for content ${content.id} against embedding config ${attachment.embeddingConfig.id}: ${
            error instanceof Error ? error.message : String(error)
          }`,
          {
            module: 'EmbeddingIndexerService',
            method: 'deleteOne',
            ...this.contextService.getLoggingContext(),
            contentId: content.id,
            embeddingConfigId: attachment.embeddingConfig.id,
          },
        );
      }
    }
  }

  /**
   * One page of a reindex - re-indexing (Problem 5) and new-config backfill
   * both reuse this: recompute the user_integration_content x
   * currently-attached-embedding_config cross product for content in
   * [skip, skip+pageSize) and regenerate embeddings for it. Doesn't re-pull
   * from the external source - only reprocesses content already stored
   * locally. Reads `attached` fresh on every call (not passed in/cached by
   * the caller) so a config attached while a multi-page reindex is still
   * in flight gets picked up by the pages that haven't run yet, instead of
   * needing a second full pass - see EmbeddingReindexProcessor, which calls
   * this once per page and enqueues the next one until `done`.
   */
  async reindexPage(
    userIntegrationId: string,
    skip: number,
    pageSize = 50,
  ): Promise<{ processedInPage: number; total: number; done: boolean }> {
    const attached =
      await this.userIntegrationEmbeddingConfigService.readManyAttached(
        userIntegrationId,
      );

    if (attached.length === 0) {
      return { processedInPage: 0, total: 0, done: true };
    }

    const { results, total } =
      await this.userIntegrationContentService.readMany({
        inUserIntegrationIds: [userIntegrationId],
        skip,
        limit: pageSize,
      });

    for (const content of results) {
      for (const attachment of attached) {
        try {
          await this.embedContentForConfig(content, attachment);
        } catch (error) {
          this.logger.warnWithContext(
            `Failed to re-embed content ${content.id} against embedding config ${attachment.embeddingConfig.id}: ${
              error instanceof Error ? error.message : String(error)
            }`,
            {
              module: 'EmbeddingIndexerService',
              method: 'reindexPage',
              ...this.contextService.getLoggingContext(),
              userIntegrationId,
              contentId: content.id,
              embeddingConfigId: attachment.embeddingConfig.id,
            },
          );
        }
      }
    }

    const done = results.length === 0 || skip + pageSize >= total;

    return { processedInPage: results.length, total, done };
  }

  private async embedContentForConfig(
    content: UserIntegrationContent,
    attachment: AttachedEmbeddingConfig,
  ): Promise<void> {
    const { embeddingConfig } = attachment;

    // Clear out whatever this (content, embeddingConfig) pair had indexed
    // before re-embedding. embeddingChunkDocId is only deterministic per
    // chunk index, so if this content re-chunks into fewer chunks than last
    // time (or now has no body at all), the old higher-index chunks would
    // otherwise never be removed and would keep surfacing in vector search
    // results for text the content no longer has. A no-op on first-ever
    // index (nothing to delete yet).
    await this.embeddingOpenSearchService.deleteChunksByContentId(
      embeddingConfig.id,
      content.id,
    );

    const body = content.content?.body || content.searchableText || '';
    if (body.trim().length < MIN_EMBEDDABLE_BODY_LENGTH) {
      return;
    }

    // Resolution order: this attachment's own override -> the
    // embedding_config's own config value -> hardcoded default. Lets one
    // embedding_config be reused across integrations with different
    // chunking needs without duplicating credentials just to vary chunk
    // size - see plans/advanced-search-vector-embeddings.md.
    const chunkSize =
      attachment.chunkSize ?? embeddingConfig.chunkSize ?? DEFAULT_CHUNK_SIZE;
    const chunkOverlap =
      attachment.chunkOverlap ??
      embeddingConfig.chunkOverlap ??
      DEFAULT_CHUNK_OVERLAP;

    const chunks = chunkText(body, chunkSize, chunkOverlap);

    if (chunks.length === 0) {
      return;
    }

    const embeddings = await buildEmbeddings(
      embeddingConfig.provider,
      { apiKey: embeddingConfig.apiKey },
      { model: embeddingConfig.model, baseUrl: embeddingConfig.baseUrl },
    );

    const vectors = await embeddings.embedDocuments(
      chunks.map((chunk) => chunk.chunkText),
    );

    // LangChain's unified Embeddings interface (embedDocuments/embedQuery)
    // doesn't surface token usage - that would require bypassing the
    // abstraction per-provider. Deferred; tokenCount stays null until
    // that's built (see plans/advanced-search-vector-embeddings.md
    // "Metrics / cost tracking").
    const documents: EmbeddingChunkDocument[] = chunks.map((chunk, index) => ({
      contentId: content.id,
      embeddingConfigId: embeddingConfig.id,
      userId: content.userId,
      userIntegrationId: content.userIntegrationId,
      chunkIndex: chunk.chunkIndex,
      chunkStart: chunk.chunkStart,
      chunkEnd: chunk.chunkEnd,
      chunkText: chunk.chunkText,
      vector: vectors[index],
      tokenCount: null,
    }));

    await this.embeddingOpenSearchService.indexChunks(
      embeddingConfig.id,
      documents,
    );
  }
}
