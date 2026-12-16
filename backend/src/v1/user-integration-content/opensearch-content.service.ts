import { Inject, Injectable } from '@nestjs/common';
import { Client } from '@opensearch-project/opensearch';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { OPENSEARCH_INDEX } from '../../common/config/secrets';

import { UserIntegrationContent } from './user-integration-content.service';
import { opensearchContentLogs } from './opensearch-content.log';

// Shared with SearchService's searchOpenSearch strategy - one alias
// for V1, pointing at an explicitly-mapped physical index (english
// analyzer, keyword-only id fields, unindexed metadata - see
// migrations/opensearch/1793367900000-create-user-integration-content-mapping.ts).
// Overridable via OPENSEARCH_INDEX so deployments sharing one OpenSearch
// cluster across environments don't collide in the same index; the
// "_alias" suffix must match the alias name that migration derives from
// the same base value.
export const USER_INTEGRATION_CONTENT_INDEX = `${OPENSEARCH_INDEX || 'user_integration_content'}_alias`;

/**
 * A content row's mirror document in OpenSearch, as indexOne() writes it.
 * Read back, its dates are ISO strings.
 */
export interface ContentDocument {
  userId: string;
  userIntegrationId: string;
  integrationDomain: string;
  integrationVersion: string | null;
  content: Record<string, unknown>;
  contentSize: number | null;
  externalId: string | null;
  externalTimestamp: string | null;
  searchableText: string | null;
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class OpenSearchContentService {
  constructor(
    @Inject('OPENSEARCH_CLIENT') private readonly client: Client,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  /**
   * Index a single content row into OpenSearch, mirroring what was just
   * saved to Postgres. The document id is the Postgres row's own uuid, so
   * a re-index (e.g. content changed on a later sync) overwrites the same
   * document instead of creating a duplicate - the same idempotency
   * principle already enforced on the Postgres side by the
   * (userIntegrationId, externalId) unique index.
   */
  async indexOne(content: UserIntegrationContent): Promise<void> {
    const context = {
      module: 'OpenSearchContentService',
      method: 'indexOne',
      ...this.contextService.getLoggingContext(),
      contentId: content.id,
      userIntegrationId: content.userIntegrationId,
    };

    this.logger.logWithContext(
      opensearchContentLogs.indexOneStarting.replace({
        id: content.id,
        integrationId: content.userIntegrationId,
      }),
      context,
    );

    try {
      await this.client.index({
        index: USER_INTEGRATION_CONTENT_INDEX,
        id: content.id,
        body: {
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
        opensearchContentLogs.indexOneComplete.replace({ id: content.id }),
        context,
      );
    } catch (error) {
      this.logger.errorWithContext(
        opensearchContentLogs.indexOneFailed.replace({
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
   * Remove a content row's mirror document from OpenSearch - used when
   * the row itself was soft-deleted (an integration reported the item as
   * deleted). A missing document is fine (never indexed, or a previous
   * delete already got this far) - same tolerance as
   * EmbeddingOpenSearchService.deleteIndex. `ignore: [404]` is a
   * transport option, so it goes in the client's SECOND argument. Passed in
   * the request params (as it was from the 2026-11-02 OpenSearch switch until
   * this fix), the client sends it to the server as a query parameter and
   * OpenSearch rejects every delete with "unrecognized parameter: [ignore]"
   * - which left soft-deleted content searchable (XDOa1gnW findings).
   */
  async deleteOne(contentId: string): Promise<void> {
    const context = {
      module: 'OpenSearchContentService',
      method: 'deleteOne',
      ...this.contextService.getLoggingContext(),
      contentId,
    };

    this.logger.logWithContext(
      opensearchContentLogs.deleteOneStarting.replace({ id: contentId }),
      context,
    );

    try {
      await this.client.delete(
        { index: USER_INTEGRATION_CONTENT_INDEX, id: contentId },
        { ignore: [404] },
      );

      this.logger.logWithContext(
        opensearchContentLogs.deleteOneComplete.replace({ id: contentId }),
        context,
      );
    } catch (error) {
      this.logger.errorWithContext(
        opensearchContentLogs.deleteOneFailed.replace({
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
