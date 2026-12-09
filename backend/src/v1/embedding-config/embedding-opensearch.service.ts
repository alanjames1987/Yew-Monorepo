import { Inject, Injectable } from '@nestjs/common';
import { Client } from '@opensearch-project/opensearch';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

// One OpenSearch index per embedding_config, not a shared index -
// knn_vector fields require a fixed dimension per field in the mapping,
// and different providers/models produce different-dimension vectors.
// See plans/advanced-search-vector-embeddings.md "Elasticsearch chunk
// documents" (written before the OpenSearch move - the dimension
// constraint is identical on both engines) for the full reasoning.
export function embeddingIndexName(embeddingConfigId: string): string {
  return `embedding_chunks_${embeddingConfigId}`;
}

// Matches every embedding_config's index at once - see
// deleteChunksByContentIds, the one caller that needs "all of them"
// rather than one specific config's index. Kept next to
// embeddingIndexName so the two stay in sync if the naming scheme ever
// changes.
const EMBEDDING_CHUNK_INDEX_WILDCARD = 'embedding_chunks_*';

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

// embedding_config.config.similarity is a loose user-set string (see
// EmbeddingConfigService.createOne), not a fixed enum - this is the
// known-supported set this service actually maps to an OpenSearch
// space_type. Anything else fails loudly in provisionIndex() rather than
// silently picking a default that doesn't match what the caller asked for.
export type VectorSimilarity = 'cosine' | 'dot_product' | 'l2_norm';

// Maps the Elasticsearch-era similarity vocabulary (kept as-is in
// embedding_config.config.similarity for continuity) to OpenSearch's
// space_type naming for the `lucene` engine, which supports exactly
// l2/cosinesimil/innerproduct - see
// https://docs.opensearch.org/latest/mappings/supported-field-types/knn-methods-engines/.
function toSpaceType(similarity: VectorSimilarity): string {
  switch (similarity) {
    case 'cosine':
      return 'cosinesimil';
    case 'dot_product':
      return 'innerproduct';
    case 'l2_norm':
      return 'l2';
    default:
      throw new Error(`Unsupported vector similarity: "${similarity}"`);
  }
}

@Injectable()
export class EmbeddingOpenSearchService {
  constructor(
    @Inject('OPENSEARCH_CLIENT') private readonly client: Client,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  /**
   * Provisioned as a side effect of embedding_config creation, right
   * after the validation call returns `dimension` - see
   * EmbeddingConfigService.createOne. Similarity metric defaults to
   * cosine (near-universal for text embeddings).
   *
   * `engine: 'lucene'` deliberately, not the default `faiss` - every
   * vector search here is always filtered by integration (see searchVector()
   * below), and lucene's efficient k-NN filtering (filter evaluated
   * during graph traversal, not as a post-filter) handles that
   * consistently; faiss's filtering story is engine-version-dependent.
   * `settings.index.knn: true` is required at the index level - unlike
   * Elasticsearch's dense_vector, a knn_vector field alone doesn't
   * enable k-NN search without this.
   */
  async provisionIndex(
    embeddingConfigId: string,
    dimension: number,
    similarity: VectorSimilarity = 'cosine',
  ): Promise<void> {
    const index = embeddingIndexName(embeddingConfigId);
    const context = {
      module: 'EmbeddingOpenSearchService',
      method: 'provisionIndex',
      ...this.contextService.getLoggingContext(),
      embeddingConfigId,
      index,
    };

    const { body: exists } = await this.client.indices.exists({ index });
    if (exists) {
      this.logger.logWithContext(
        `OpenSearch index ${index} already exists, skipping provisioning`,
        context,
      );
      return;
    }

    await this.client.indices.create({
      index,
      body: {
        settings: {
          index: { knn: true },
        },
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
              type: 'knn_vector',
              dimension,
              // engine + space_type belong INSIDE method on OpenSearch 2.19
              // - as field-level params they're rejected with
              // mapper_parsing_exception "unknown parameter [engine]", which
              // breaks embedding_config creation (prod runs 2.19.1). Caught
              // by the frontend config-create tests (Trello ioOIGM1v), which
              // hit the real OpenSearch rather than mocking it.
              method: {
                name: 'hnsw',
                engine: 'lucene',
                space_type: toSpaceType(similarity),
                // ef_search (query-time recall/candidate-pool tuning,
                // the closest analog to Elasticsearch's num_candidates)
                // left at OpenSearch's own default rather than set here
                // - a real tuning-loop candidate, not asserted as final.
                parameters: {},
              },
            },
          },
        },
      },
    });

    this.logger.logWithContext(
      `OpenSearch index ${index} provisioned with dimension ${dimension}`,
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

    this.logger.logWithContext(`OpenSearch index ${index} deleted`, {
      module: 'EmbeddingOpenSearchService',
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
   * embeddingChunkDocId(). The OpenSearch client's bulk() takes a flat
   * `body` array of alternating action/document objects - there's no
   * `operations` convenience key the way the Elasticsearch 8.x client
   * this replaced had.
   */
  async indexChunks(
    embeddingConfigId: string,
    documents: EmbeddingChunkDocument[],
  ): Promise<void> {
    if (documents.length === 0) {
      return;
    }

    const index = embeddingIndexName(embeddingConfigId);
    const body = documents.flatMap((doc) => [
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

    await this.client.bulk({ body, refresh: false });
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
      body: { query: { term: { contentId } } },
      refresh: false,
      ignore_unavailable: true,
    });

    this.logger.logWithContext(
      `Deleted existing chunk documents for content ${contentId} in embedding config ${embeddingConfigId}`,
      {
        module: 'EmbeddingOpenSearchService',
        method: 'deleteChunksByContentId',
        ...this.contextService.getLoggingContext(),
        embeddingConfigId,
        contentId,
      },
    );
  }

  /**
   * Delete every chunk document for a batch of content ids, across every
   * embedding_config's index - used when a whole user-integration (and
   * therefore all of its content) is soft deleted in bulk
   * (UserIntegrationContentService.softDeleteByUserIntegrationId). Unlike
   * deleteChunksByContentId, the caller there has no reason to know which
   * embedding_config(s) were ever attached to that integration, so this
   * targets the `embedding_chunks_*` wildcard instead of one config's
   * index - every chunk document already carries its own contentId
   * regardless of which index it lives in, so a single deleteByQuery
   * against the wildcard finds all of them in one round trip.
   * ignore_unavailable/allow_no_indices: true - fine if no embedding_config
   * has ever indexed anything yet.
   */
  async deleteChunksByContentIds(contentIds: string[]): Promise<void> {
    if (contentIds.length === 0) {
      return;
    }

    await this.client.deleteByQuery({
      index: EMBEDDING_CHUNK_INDEX_WILDCARD,
      body: { query: { terms: { contentId: contentIds } } },
      refresh: false,
      ignore_unavailable: true,
      allow_no_indices: true,
    } as any);

    this.logger.logWithContext(
      `Deleted existing chunk documents for ${contentIds.length} content id(s) across all embedding configs`,
      {
        module: 'EmbeddingOpenSearchService',
        method: 'deleteChunksByContentIds',
        ...this.contextService.getLoggingContext(),
        contentIdCount: contentIds.length,
      },
    );
  }

  /**
   * kNN search scoped by userId/userIntegrationId, denormalized directly
   * onto each chunk document - mirrors the same security-filter pattern
   * SearchService.searchOpenSearch() already uses for full-text search,
   * so this never needs to join back to Postgres to enforce ownership.
   *
   * Query shape is OpenSearch-specific, not a port of Elasticsearch's
   * top-level `knn` search clause: the field name being searched
   * ("vector") nests *inside* `query.knn`, and `filter` lives inside
   * that same per-field object (efficient filtering - evaluated during
   * HNSW graph traversal, not a post-filter) rather than as a sibling of
   * `knn`. There's no `num_candidates` equivalent at query time; recall
   * is controlled by the index's `method.parameters` (ef_search) set at
   * provisionIndex() time instead - see the comment there.
   */
  async searchVector(
    embeddingConfigId: string,
    queryVector: number[],
    // The integrations whose content the caller may see: every integration
    // in their organization (SearchService.readOrganizationScope)
    scopeUserIntegrationIds: string[],
    options: {
      k?: number;
      inUserIntegrationIds?: string[];
      ninUserIntegrationIds?: string[];
      // contentId, not this index's own chunk-document _id - a document
      // can have several chunks, and inIds/ninIds filter by the parent
      // UserIntegrationContent id, same as search.service.ts's text
      // engines do against content.id.
      inIds?: string[];
      ninIds?: string[];
    } = {},
  ): Promise<{
    hits: EmbeddingVectorSearchHit[];
    request: Record<string, any>;
  }> {
    const index = embeddingIndexName(embeddingConfigId);
    const k = options.k ?? 10;

    const filter: Record<string, any>[] = [
      { terms: { userIntegrationId: scopeUserIntegrationIds } },
    ];
    if (options.inUserIntegrationIds?.length) {
      filter.push({
        terms: { userIntegrationId: options.inUserIntegrationIds },
      });
    }
    if (options.inIds?.length) {
      filter.push({ terms: { contentId: options.inIds } });
    }

    // Was declared but never actually applied - ninUserIntegrationIds
    // silently did nothing against this index even though the same
    // option works on both text engines (see search.service.ts).
    const mustNot: Record<string, any>[] = [];
    if (options.ninUserIntegrationIds?.length) {
      mustNot.push({
        terms: { userIntegrationId: options.ninUserIntegrationIds },
      });
    }
    if (options.ninIds?.length) {
      mustNot.push({ terms: { contentId: options.ninIds } });
    }

    const context = {
      module: 'EmbeddingOpenSearchService',
      method: 'searchVector',
      ...this.contextService.getLoggingContext(),
      embeddingConfigId,
      index,
    };

    // Built once and reused for both the actual call and the debug
    // response (SearchService's `debug=true` query param) - see
    // docs/homelab/configuration/embeddings-setup.md and search.service.ts.
    const request = {
      index,
      body: {
        size: k,
        // Never ask for the vector back. Matching uses the vector index
        // either way; the hit only needs its label (contentId, chunkIndex,
        // chunkText), and the document itself comes from Postgres. Asking
        // for it also makes OpenSearch 3.x's k-NN "derived source" rebuild
        // it from the .vec files, which after a segment merge can read a
        // closed file and fail every search with a causeless "all shards
        // failed" (AlreadyClosedException, k-NN #3138; hit on prod
        // 2026-12-09). 4096 floats per hit were also thrown away unread.
        _source: { excludes: ['vector'] },
        query: {
          knn: {
            vector: {
              vector: queryVector,
              k,
              filter: { bool: { filter, must_not: mustNot } },
            },
          },
        },
      },
    };

    try {
      const { body: response } = await this.client.search(request);

      const hits = response.hits.hits.map((hit: any) => {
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
      // Degrade gracefully (no hits) rather than failing the whole search -
      // the index may legitimately not exist yet if a config was just
      // attached and nothing has been (re-)indexed. BUT log at ERROR, not
      // warn: a persistent failure here silently turns hybrid search into
      // text-only, which is exactly how an undersized-heap kNN outage hid for
      // weeks (OpenSearch returning a causeless "all shards failed" on
      // large-k searches). This must be loud and visible. See Trello REsMh2fs.
      this.logger.errorWithContext(
        `Vector search against ${index} failed - DEGRADING TO TEXT-ONLY for this query (not a hard failure, but vector recall is lost): ${
          error instanceof Error ? error.message : String(error)
        }`,
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      return { hits: [], request };
    }
  }
}
