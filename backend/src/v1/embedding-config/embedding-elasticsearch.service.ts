import { Inject, Injectable } from '@nestjs/common';
import { Client } from '@elastic/elasticsearch';
import type { MappingDenseVectorSimilarity } from '@elastic/elasticsearch/lib/api/types';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { TextChunk } from './chunk';

// One Elasticsearch index per embedding_config, not a shared index -
// dense_vector fields require a fixed dimension per field in the
// mapping, and different providers/models produce different-dimension
// vectors. See plans/advanced-search-vector-embeddings.md "Elasticsearch
// chunk documents" for the full reasoning.
export function embeddingIndexName(embeddingConfigId: string): string {
  return `embedding_chunks_${embeddingConfigId}`;
}

// Deterministic per (contentId, embeddingConfigId, chunkIndex) so
// re-indexing/re-embedding overwrites the existing chunk document
// instead of creating a duplicate.
export function embeddingChunkDocId(
  contentId: string,
  embeddingConfigId: string,
  chunkIndex: number,
): string {
  return `${contentId}:${embeddingConfigId}:${chunkIndex}`;
}

export interface EmbeddingChunkDocument {
  contentId: string;
  embeddingConfigId: string;
  userId: string;
  userIntegrationId: string;
  chunkIndex: number;
  chunkStart: number;
  chunkEnd: number;
  chunkText: string;
  vector: number[];
  tokenCount: number | null;
}

export interface EmbeddingVectorSearchHit {
  contentId: string;
  embeddingConfigId: string;
  chunkIndex: number;
  chunkText: string;
  score: number;
}

@Injectable()
export class EmbeddingElasticsearchService {
  constructor(
    @Inject('ELASTICSEARCH_CLIENT') private readonly client: Client,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  /**
   * Provisioned as a side effect of embedding_config creation, right
   * after the validation call returns `dimension` - see
   * EmbeddingConfigService.createOne. Similarity metric defaults to
   * cosine (near-universal for text embeddings).
   */
  async provisionIndex(
    embeddingConfigId: string,
    dimension: number,
    similarity: MappingDenseVectorSimilarity = 'cosine',
  ): Promise<void> {
    const index = embeddingIndexName(embeddingConfigId);
    const context = {
      module: 'EmbeddingElasticsearchService',
      method: 'provisionIndex',
      ...this.contextService.getLoggingContext(),
      embeddingConfigId,
      index,
    };

    const exists = await this.client.indices.exists({ index });
    if (exists) {
      this.logger.logWithContext(
        `Elasticsearch index ${index} already exists, skipping provisioning`,
        context,
      );
      return;
    }

    await this.client.indices.create({
      index,
      mappings: {
        properties: {
          contentId: { type: 'keyword' },
          embeddingConfigId: { type: 'keyword' },
          userId: { type: 'keyword' },
          userIntegrationId: { type: 'keyword' },
          chunkIndex: { type: 'integer' },
          chunkStart: { type: 'integer' },
          chunkEnd: { type: 'integer' },
          chunkText: { type: 'text' },
          tokenCount: { type: 'integer' },
          vector: {
            type: 'dense_vector',
            dims: dimension,
            index: true,
            similarity,
          },
        },
      },
    });

    this.logger.logWithContext(
      `Elasticsearch index ${index} provisioned with dimension ${dimension}`,
      context,
    );
  }

  /**
   * Drops a config's chunk index - called when its embedding_config is
   * deleted. A missing index is fine (nothing was ever indexed, or a
   * previous delete already got this far).
   */
  async deleteIndex(embeddingConfigId: string): Promise<void> {
    const index = embeddingIndexName(embeddingConfigId);

    await this.client.indices.delete({ index, ignore_unavailable: true });

    this.logger.logWithContext(`Elasticsearch index ${index} deleted`, {
      module: 'EmbeddingElasticsearchService',
      method: 'deleteIndex',
      ...this.contextService.getLoggingContext(),
      embeddingConfigId,
      index,
    });
  }

  /**
   * Writes one chunk document per chunk, in bulk. Deterministic ids mean
   * re-running this for the same (contentId, embeddingConfigId) pair
   * overwrites in place rather than duplicating - see
   * embeddingChunkDocId().
   */
  async indexChunks(
    embeddingConfigId: string,
    documents: EmbeddingChunkDocument[],
  ): Promise<void> {
    if (documents.length === 0) {
      return;
    }

    const index = embeddingIndexName(embeddingConfigId);
    const operations = documents.flatMap((doc) => [
      {
        index: {
          _index: index,
          _id: embeddingChunkDocId(
            doc.contentId,
            doc.embeddingConfigId,
            doc.chunkIndex,
          ),
        },
      },
      doc,
    ]);

    await this.client.bulk({ operations, refresh: false });
  }

  /**
   * Delete every chunk document for one content row in one embedding
   * config's index. Two callers: EmbeddingIndexerService.deleteOne (the
   * content row itself was soft-deleted) and embedContentForConfig, which
   * calls this first on every re-embed - embeddingChunkDocId is only
   * deterministic per chunk index, so if re-chunked content produces fewer
   * chunks than before, the higher-index chunks from the previous version
   * would otherwise never be removed and would stay stale in vector search
   * results forever. ignore_unavailable: true - the config's index may not
   * exist yet (nothing embedded for it so far).
   */
  async deleteChunksByContentId(
    embeddingConfigId: string,
    contentId: string,
  ): Promise<void> {
    const index = embeddingIndexName(embeddingConfigId);

    await this.client.deleteByQuery({
      index,
      query: { term: { contentId } },
      refresh: false,
      ignore_unavailable: true,
    });

    this.logger.logWithContext(
      `Deleted existing chunk documents for content ${contentId} in embedding config ${embeddingConfigId}`,
      {
        module: 'EmbeddingElasticsearchService',
        method: 'deleteChunksByContentId',
        ...this.contextService.getLoggingContext(),
        embeddingConfigId,
        contentId,
      },
    );
  }

  /**
   * kNN search scoped by userId/userIntegrationId, denormalized directly
   * onto each chunk document - mirrors the same security-filter pattern
   * SearchService.searchElasticsearch() already uses for full-text
   * search, so this never needs to join back to Postgres to enforce
   * ownership.
   */
  async searchVector(
    embeddingConfigId: string,
    queryVector: number[],
    userId: string,
    options: {
      k?: number;
      inUserIntegrationIds?: string[];
      ninUserIntegrationIds?: string[];
    } = {},
  ): Promise<{
    hits: EmbeddingVectorSearchHit[];
    request: Record<string, any>;
  }> {
    const index = embeddingIndexName(embeddingConfigId);
    const k = options.k ?? 10;

    const filter: Record<string, any>[] = [{ term: { userId } }];
    if (options.inUserIntegrationIds?.length) {
      filter.push({
        terms: { userIntegrationId: options.inUserIntegrationIds },
      });
    }

    const context = {
      module: 'EmbeddingElasticsearchService',
      method: 'searchVector',
      ...this.contextService.getLoggingContext(),
      embeddingConfigId,
      index,
    };

    // Built once and reused for both the actual call and the debug
    // response (SearchService's `debug=true` query param) - see
    // docs/docs/backend/embeddings-setup.md and search.service.ts.
    const request = {
      index,
      knn: {
        field: 'vector',
        query_vector: queryVector,
        k,
        num_candidates: Math.max(k * 10, 50),
        filter,
      },
      size: k,
    };

    try {
      const response = await this.client.search(request);

      const hits = response.hits.hits.map((hit) => {
        const source = hit._source as Record<string, any>;
        return {
          contentId: source.contentId,
          embeddingConfigId: source.embeddingConfigId,
          chunkIndex: source.chunkIndex,
          chunkText: source.chunkText,
          score: hit._score ?? 0,
        };
      });

      return { hits, request };
    } catch (error) {
      // Index may not exist yet if a config was just attached and nothing
      // has been (re-)indexed against it - treat as "no results" rather
      // than a hard failure.
      this.logger.warnWithContext(
        `Vector search against ${index} failed (treating as no results): ${
          error instanceof Error ? error.message : String(error)
        }`,
        context,
      );
      return { hits: [], request };
    }
  }
}
