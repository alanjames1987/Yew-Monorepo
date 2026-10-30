import { Client } from '@elastic/elasticsearch';

import { EsMigrationInterface } from './es-migration.interface';
import { ELASTICSEARCH_INDEX } from '../../common/config/secrets';

// Fresh baseline (replaces the old create-user-integration-content-v2-mapping
// migration, which existed to reindex a legacy dynamically-mapped index into
// this one on a live, already-populated cluster - not needed starting from
// nothing). Index name still goes through an alias, not a bare name, so a
// future mapping change can repeat this same create-new-index-and-swap-alias
// pattern without ever mutating a live index in place - see
// es-migration.interface.ts for why that matters for Elasticsearch
// specifically.
const INDEX = `${ELASTICSEARCH_INDEX || 'user_integration_content'}_v2`;
const ALIAS = `${ELASTICSEARCH_INDEX || 'user_integration_content'}_alias`;

export default {
  name: '1793367900000-create-user-integration-content-mapping',

  async up(client: Client): Promise<void> {
    const indexExists = await client.indices.exists({ index: INDEX });
    if (!indexExists) {
      await client.indices.create({
        index: INDEX,
        mappings: {
          properties: {
            // Identifiers - only ever queried via exact term/terms
            // filters (see search.service.ts), never full-text searched.
            userId: { type: 'keyword' },
            userIntegrationId: { type: 'keyword' },
            integrationDomain: { type: 'keyword' },
            integrationVersion: { type: 'keyword' },
            externalId: { type: 'keyword' },

            content: {
              properties: {
                // The only fields actually meant for full-text
                // relevance - english analyzer (built-in English
                // stopword list) instead of the default `standard`
                // analyzer's none.
                title: { type: 'text', analyzer: 'english' },
                summary: { type: 'text', analyzer: 'english' },
                body: { type: 'text', analyzer: 'english' },
                // A URL - exact retrieval only, never analyzed text.
                source: { type: 'keyword' },
                // Free-form per-integration blob (BaseContent.metadata) -
                // no shared schema across integrations. enabled:false
                // keeps it retrievable in _source for API responses, but
                // never indexed - never a ranking input, see
                // feedback_no_metadata_in_ranking.
                metadata: { type: 'object', enabled: false },
              },
            },

            contentSize: { type: 'integer' },
            externalTimestamp: { type: 'date' },
            // Generated from content for full-text search - same
            // analyzer as title/summary/body.
            searchableText: { type: 'text', analyzer: 'english' },
            createdAt: { type: 'date' },
            updatedAt: { type: 'date' },
          },
        },
      });
    }

    const aliasExists = await client.indices.existsAlias({ name: ALIAS });
    if (!aliasExists) {
      await client.indices.putAlias({ index: INDEX, name: ALIAS });
    }
  },

  async down(client: Client): Promise<void> {
    const aliasExists = await client.indices.existsAlias({ name: ALIAS });
    if (aliasExists) {
      await client.indices.deleteAlias({ index: INDEX, name: ALIAS });
    }
  },
} satisfies EsMigrationInterface;
