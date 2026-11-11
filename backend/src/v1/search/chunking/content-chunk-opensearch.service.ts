import { Inject, Injectable } from '@nestjs/common';
import { Client } from '@opensearch-project/opensearch';

import { CustomLoggerService } from '../../../common/logger/logger.service';
import { ContextService } from '../../../common/context/context.service';
import { OPENSEARCH_INDEX } from '../../../common/config/secrets';

// Mirrors how opensearch-content.service.ts derives its own index
// constant - must match the alias name the migration
// (1794387275502-create-content-chunks-mapping.ts) actually creates.
export const CONTENT_CHUNKS_INDEX = `${OPENSEARCH_INDEX || 'user_integration_content'}_chunks_alias`;

export type ContentChunkType =
  | 'prose'
  | 'email'
  | 'phone'
  | 'url'
  | 'address'
  | 'title'
  | 'source-segment';

export interface ContentChunkDocument {
  contentId: string;
  userId: string;
  userIntegrationId: string;
  integrationDomain: string;
  chunkType: ContentChunkType;
  chunkIndex: number;
  chunkStart: number;
  chunkEnd: number;
  chunkText: string;
}

export interface ContentChunkSearchHit {
  contentId: string;
  chunkType: ContentChunkType;
  chunkIndex: number;
  chunkText: string;
  score: number;
}

// Deterministic per (contentId, chunkType, chunkIndex) so re-chunking the
// same content overwrites its existing chunk documents instead of
// duplicating them - same reasoning as embeddingChunkDocId.
export function contentChunkDocId(
  contentId: string,
  chunkType: ContentChunkType,
  chunkIndex: number,
): string {
  return `${contentId}:${chunkType}:${chunkIndex}`;
}

/**
 * Writes/queries the BM25 chunk index for the chunk-based search
 * rearchitecture (see the Trello epic: chunk-based BM25 + OpenSearch
 * collapse + RRF fusion). One shared static index (unlike the per-config
 * embedding chunk indices - there's no per-field dimension constraint
 * here, every chunk type shares the same plain-text mapping), provisioned
 * by the migration, not by this service.
 */
@Injectable()
export class ContentChunkOpenSearchService {
  constructor(
    @Inject('OPENSEARCH_CLIENT') private readonly client: Client,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  /**
   * Writes one chunk document per chunk, in bulk. Deterministic ids mean
   * re-running this for the same contentId overwrites in place rather
   * than duplicating - see contentChunkDocId().
   */
  async indexChunks(documents: ContentChunkDocument[]): Promise<void> {
    if (documents.length === 0) {
      return;
    }

    const now = new Date().toISOString();
    const body = documents.flatMap((doc) => [
      {
        index: {
          _index: CONTENT_CHUNKS_INDEX,
          _id: contentChunkDocId(doc.contentId, doc.chunkType, doc.chunkIndex),
        },
      },
      { ...doc, createdAt: now, updatedAt: now },
    ]);

    await this.client.bulk({ body, refresh: false });
  }

  /**
   * Delete every chunk document for one content row, across every chunk
   * type. contentChunkDocId is only deterministic per (chunkType,
   * chunkIndex) pair, so if re-chunked content produces fewer chunks of a
   * given type than before (or drops a chunk type entirely), the old
   * higher-index/removed-type chunks would otherwise never be removed and
   * would stay stale in search results forever. Called first on every
   * re-chunk, same pattern as EmbeddingOpenSearchService.deleteChunksByContentId.
   */
  async deleteChunksByContentId(contentId: string): Promise<void> {
    await this.client.deleteByQuery({
      index: CONTENT_CHUNKS_INDEX,
      body: { query: { term: { contentId } } },
      refresh: false,
      ignore_unavailable: true,
    });

    this.logger.logWithContext(
      `Deleted existing content chunk documents for content ${contentId}`,
      {
        module: 'ContentChunkOpenSearchService',
        method: 'deleteChunksByContentId',
        ...this.contextService.getLoggingContext(),
        contentId,
      },
    );
  }
}
