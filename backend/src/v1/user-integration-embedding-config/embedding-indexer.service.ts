import { Injectable } from '@nestjs/common';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import {
  UserIntegrationContentService,
  UserIntegrationContent,
} from '../user-integration-content/user-integration-content.service';

import { EmbeddingElasticsearchService } from '../embedding-config/embedding-elasticsearch.service';
import { EmbeddingChunkDocument } from '../embedding-config/embedding-elasticsearch.service';
import { buildEmbeddings } from '../embedding-config/providers/build-embeddings';
import { chunkText } from '../embedding-config/chunk';

import {
  UserIntegrationEmbeddingConfigService,
  AttachedEmbeddingConfig,
} from './user-integration-embedding-config.service';

const DEFAULT_CHUNK_SIZE = 2000;
const DEFAULT_CHUNK_OVERLAP = 200;

@Injectable()
export class EmbeddingIndexerService {
  constructor(
    private readonly userIntegrationEmbeddingConfigService: UserIntegrationEmbeddingConfigService,
    private readonly embeddingElasticsearchService: EmbeddingElasticsearchService,
    private readonly userIntegrationContentService: UserIntegrationContentService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  /**
   * Step 2-3 of the indexing flow: look up every embedding_config
   * attached to this content's userIntegrationId, and for each, chunk +
   * embed + write. Mirrors ElasticsearchContentService.indexOne's call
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
   * deleting a content row (see ElasticsearchContentService.deleteOne for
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
        await this.embeddingElasticsearchService.deleteChunksByContentId(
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
    await this.embeddingElasticsearchService.deleteChunksByContentId(
      embeddingConfig.id,
      content.id,
    );

    const body = content.content?.body || content.searchableText || '';
    if (!body) {
      return;
    }

    // Resolution order: this attachment's own override -> the
    // embedding_config's own config value -> hardcoded default. Lets one
    // embedding_config be reused across integrations with different
    // chunking needs without duplicating credentials just to vary chunk
    // size - see plans/advanced-search-vector-embeddings.md.
    const chunkSize =
      attachment.chunkSize ??
      embeddingConfig.config?.chunkSize ??
      DEFAULT_CHUNK_SIZE;
    const chunkOverlap =
      attachment.chunkOverlap ??
      embeddingConfig.config?.chunkOverlap ??
      DEFAULT_CHUNK_OVERLAP;

    const chunks = chunkText(body, chunkSize, chunkOverlap);

    if (chunks.length === 0) {
      return;
    }

    const embeddings = await buildEmbeddings(
      embeddingConfig.provider,
      embeddingConfig.credentials || {},
      embeddingConfig.config || {},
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

    await this.embeddingElasticsearchService.indexChunks(
      embeddingConfig.id,
      documents,
    );
  }
}
