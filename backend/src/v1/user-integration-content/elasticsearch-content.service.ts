import { Inject, Injectable } from '@nestjs/common';
import { Client } from '@elastic/elasticsearch';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { ELASTICSEARCH_INDEX } from '../../common/config/secrets';

import { UserIntegrationContent } from './user-integration-content.service';
import { elasticsearchContentLogs } from './elasticsearch-content.log';

// Shared with SearchService's searchElasticsearch strategy - one alias
// for V1, pointing at an explicitly-mapped physical index (english
// analyzer, keyword-only id fields, unindexed metadata - see
// migrations/es/1787888914493-create-user-integration-content-v2-mapping.ts
// and plans/elasticsearch-part-1.md). Overridable via ELASTICSEARCH_INDEX
// so deployments sharing one Elasticsearch cluster across environments
// don't collide in the same index; the "_alias" suffix must match the
// alias name that migration derives from the same base value.
export const USER_INTEGRATION_CONTENT_INDEX = `${ELASTICSEARCH_INDEX || 'user_integration_content'}_alias`;

@Injectable()
export class ElasticsearchContentService {
  constructor(
    @Inject('ELASTICSEARCH_CLIENT') private readonly client: Client,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  /**
   * Index a single content row into Elasticsearch, mirroring what was just
   * saved to Postgres. The document id is the Postgres row's own uuid, so
   * a re-index (e.g. content changed on a later sync) overwrites the same
   * document instead of creating a duplicate - the same idempotency
   * principle already enforced on the Postgres side by the
   * (userIntegrationId, externalId) unique index.
   */
  async indexOne(content: UserIntegrationContent): Promise<void> {
    const context = {
      module: 'ElasticsearchContentService',
      method: 'indexOne',
      ...this.contextService.getLoggingContext(),
      contentId: content.id,
      userIntegrationId: content.userIntegrationId,
    };

    this.logger.logWithContext(
      elasticsearchContentLogs.indexOneStarting.replace({
        id: content.id,
        integrationId: content.userIntegrationId,
      }),
      context,
    );

    try {
      await this.client.index({
        index: USER_INTEGRATION_CONTENT_INDEX,
        id: content.id,
        document: {
          userId: content.userId,
          userIntegrationId: content.userIntegrationId,
          integrationDomain: content.integrationDomain,
          integrationVersion: content.integrationVersion,
          content: content.content,
          contentSize: content.contentSize,
          externalId: content.externalId,
          externalTimestamp: content.externalTimestamp,
          searchableText: content.searchableText,
          createdAt: content.createdAt,
          updatedAt: content.updatedAt,
        },
      });

      this.logger.logWithContext(
        elasticsearchContentLogs.indexOneComplete.replace({ id: content.id }),
        context,
      );
    } catch (error) {
      this.logger.errorWithContext(
        elasticsearchContentLogs.indexOneFailed.replace({
          id: content.id,
          integrationId: content.userIntegrationId,
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  /**
   * Remove a content row's mirror document from Elasticsearch - used when
   * the row itself was soft-deleted (an integration reported the item as
   * deleted). A missing document is fine (never indexed, or a previous
   * delete already got this far) - same tolerance as
   * EmbeddingElasticsearchService.deleteIndex.
   */
  async deleteOne(contentId: string): Promise<void> {
    const context = {
      module: 'ElasticsearchContentService',
      method: 'deleteOne',
      ...this.contextService.getLoggingContext(),
      contentId,
    };

    this.logger.logWithContext(
      elasticsearchContentLogs.deleteOneStarting.replace({ id: contentId }),
      context,
    );

    try {
      await this.client.delete(
        { index: USER_INTEGRATION_CONTENT_INDEX, id: contentId },
        { ignore: [404] },
      );

      this.logger.logWithContext(
        elasticsearchContentLogs.deleteOneComplete.replace({ id: contentId }),
        context,
      );
    } catch (error) {
      this.logger.errorWithContext(
        elasticsearchContentLogs.deleteOneFailed.replace({
          id: contentId,
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }
}
