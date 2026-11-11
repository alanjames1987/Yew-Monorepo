import { Injectable } from '@nestjs/common';

import { CustomLoggerService } from '../../../common/logger/logger.service';
import { ContextService } from '../../../common/context/context.service';
import { UserIntegrationContent } from '../../user-integration-content/user-integration-content.service';
import { chunkText } from '../../embedding-config/chunk';

import {
  ContentChunkOpenSearchService,
  ContentChunkDocument,
  ContentChunkType,
} from './content-chunk-opensearch.service';
import { extractEntities, lastPathSegment } from './entity-extraction';

// Same defaults as the vector embedding chunker (DEFAULT_CHUNK_SIZE/
// DEFAULT_CHUNK_OVERLAP in embedding-indexer.service.ts) - per the plan,
// prose chunking for BM25 uses the identical mechanical strategy already
// proven for vectors, not a separately-tuned value.
const PROSE_CHUNK_SIZE = 2000;
const PROSE_CHUNK_OVERLAP = 200;

/**
 * Turns one content row into the chunk documents the BM25 chunk index
 * stores - two passes, per the Trello epic (chunk-based BM25 + OpenSearch
 * collapse + RRF fusion):
 *
 * 1. Prose: the text split into overlapping fixed-length windows via the
 *    same generic chunker the vector path already uses.
 * 2. Entities: email/phone/url/address substrings pulled out by
 *    extractEntities(), each its own small exact-match chunk.
 *
 * Both passes run over the same already-concatenated text toContent()
 * produces (content.searchableText, falling back to content.body) -
 * nothing here is integration-specific, which is the whole point: a
 * domain gets entity/prose chunking automatically just by having text,
 * with no per-integration extraction code required (contrast
 * BaseContent.identities, which only Gmail/Google Calendar implement).
 */
@Injectable()
export class ContentChunkIndexerService {
  constructor(
    private readonly contentChunkOpenSearchService: ContentChunkOpenSearchService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  async indexOne(content: UserIntegrationContent): Promise<void> {
    // Clear out whatever this content had chunked before, for the same
    // reason EmbeddingIndexerService does - re-chunking can produce fewer
    // chunks (or none at all) than last time, and deterministic ids are
    // only unique per (chunkType, chunkIndex), not a guarantee that a
    // shrunk chunk set cleans up its own leftovers.
    await this.contentChunkOpenSearchService.deleteChunksByContentId(
      content.id,
    );

    // searchableText first, not content.body - searchableText is the
    // fully concatenated text (title + body + raw sender/recipient
    // headers, see Gmail's/Calendar's toSearchableText()), and entity
    // extraction specifically needs that raw header text to find a
    // sender's email/name at all - content.body alone usually doesn't
    // repeat it. Falls back to content.body only for the (currently
    // nonexistent) case of a row with no searchableText computed.
    const text = content.searchableText || content.content?.body || '';
    if (!text.trim()) {
      return;
    }

    const documents: ContentChunkDocument[] = [
      ...this.buildProseChunks(content, text),
      ...this.buildEntityChunks(content, text),
      ...this.buildTitleChunk(content),
      ...this.buildSourceSegmentChunk(content),
    ];

    if (documents.length === 0) {
      return;
    }

    await this.contentChunkOpenSearchService.indexChunks(documents);

    this.logger.logWithContext(
      `Indexed ${documents.length} content chunk document(s)`,
      {
        module: 'ContentChunkIndexerService',
        method: 'indexOne',
        ...this.contextService.getLoggingContext(),
        contentId: content.id,
        chunkCount: documents.length,
      },
    );
  }

  /**
   * Called when a content row is deleted - see
   * EmbeddingIndexerService.deleteOne for the vector-chunk equivalent.
   * Simpler than that method: there's one shared static chunk index, not
   * one per embedding_config, so there's no attachment fan-out to loop
   * over.
   */
  async deleteOne(content: UserIntegrationContent): Promise<void> {
    await this.contentChunkOpenSearchService.deleteChunksByContentId(
      content.id,
    );
  }

  private buildProseChunks(
    content: UserIntegrationContent,
    text: string,
  ): ContentChunkDocument[] {
    return chunkText(text, PROSE_CHUNK_SIZE, PROSE_CHUNK_OVERLAP).map(
      (chunk) => ({
        contentId: content.id,
        userId: content.userId,
        userIntegrationId: content.userIntegrationId,
        integrationDomain: content.integrationDomain,
        chunkType: 'prose' as ContentChunkType,
        chunkIndex: chunk.chunkIndex,
        chunkStart: chunk.chunkStart,
        chunkEnd: chunk.chunkEnd,
        chunkText: chunk.chunkText,
      }),
    );
  }

  /**
   * One chunk holding just the title - domain-agnostic (every
   * BaseContent has one). Restores the old content.title^2 boost's
   * intent (title is the cleanest, page-unique signal) under the new
   * chunk architecture: searchOpenSearchChunks() boosts matches against
   * chunkType "title" specifically, so a title match wins the per-document
   * collapse instead of getting diluted into an undifferentiated prose
   * chunk the way it would without this.
   */
  private buildTitleChunk(
    content: UserIntegrationContent,
  ): ContentChunkDocument[] {
    const title = content.content?.title;
    if (!title || !String(title).trim()) return [];

    return [
      {
        contentId: content.id,
        userId: content.userId,
        userIntegrationId: content.userIntegrationId,
        integrationDomain: content.integrationDomain,
        chunkType: 'title' as ContentChunkType,
        chunkIndex: 0,
        chunkStart: 0,
        chunkEnd: String(title).length,
        chunkText: String(title),
      },
    ];
  }

  /**
   * One chunk holding the last path/URL segment of `source` - e.g. an
   * FTP file's basename, a crawled page's URL slug. Deliberately generic
   * (lastPathSegment has no domain awareness) rather than an
   * FTP-specific "filename" extraction - see the Trello epic discussion
   * for why a per-domain special case was rejected here.
   */
  private buildSourceSegmentChunk(
    content: UserIntegrationContent,
  ): ContentChunkDocument[] {
    const segment = lastPathSegment(content.content?.source || '');
    if (!segment) return [];

    return [
      {
        contentId: content.id,
        userId: content.userId,
        userIntegrationId: content.userIntegrationId,
        integrationDomain: content.integrationDomain,
        chunkType: 'source-segment' as ContentChunkType,
        chunkIndex: 0,
        chunkStart: 0,
        chunkEnd: segment.length,
        chunkText: segment,
      },
    ];
  }

  private buildEntityChunks(
    content: UserIntegrationContent,
    text: string,
  ): ContentChunkDocument[] {
    const entities = extractEntities(text);

    // extractEntities() returns one flat list across all entity types,
    // in document order - contentChunkDocId's chunkIndex is scoped per
    // chunkType, so each type needs its own independent counter rather
    // than reusing the entity's position in the flat list.
    const nextIndexByType = new Map<ContentChunkType, number>();

    return entities.map((entity) => {
      const chunkIndex = nextIndexByType.get(entity.type) ?? 0;
      nextIndexByType.set(entity.type, chunkIndex + 1);

      return {
        contentId: content.id,
        userId: content.userId,
        userIntegrationId: content.userIntegrationId,
        integrationDomain: content.integrationDomain,
        chunkType: entity.type as ContentChunkType,
        chunkIndex,
        chunkStart: entity.start,
        chunkEnd: entity.end,
        chunkText: entity.value,
      };
    });
  }
}
