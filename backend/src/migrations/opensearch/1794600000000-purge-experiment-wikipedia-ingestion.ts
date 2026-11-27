import { Client, Types } from '@opensearch-project/opensearch';

import { OpenSearchMigrationInterface } from './opensearch-migration.interface';
import { OPENSEARCH_INDEX } from '../../common/config/secrets';

// Purges the OpenSearch mirror of the retired
// `experiment-wikipedia-ingestion` integration (Trello card SQ7WOAk0) - the
// companion to the Postgres migration of the same name, which purges the
// relational rows a Postgres migration can touch. The integration's code
// has been deleted; this removes the three OpenSearch index families that
// mirror its content:
//
//   1. the content index               (alias `<idx>_alias`)        - carries `integrationDomain`
//   2. the content-chunks index        (alias `<idx>_chunks_alias`) - carries `integrationDomain`
//   3. the per-config vector indices   (`embedding_chunks_*`)       - carry `userIntegrationId`, NOT `integrationDomain`
//
// (1) and (2) are deletable by a term query on `integrationDomain`. (3) is
// the awkward one: an embedding chunk document only knows its
// `userIntegrationId`, not which integration domain that id belongs to, and
// this migration can't reach Postgres to resolve the mapping. So it reads
// the affected `userIntegrationId`s out of the content index first (which
// carries both fields), then deletes the vector chunks by that id set -
// before deleting the content docs those ids were read from. Hence the
// ordering below is load-bearing: collect ids, delete vectors, then delete
// content/chunks.
//
// Like every OpenSearch migration here, up() runs on every boot and must be
// idempotent (see run-opensearch-migrations.ts). It is: once the content
// docs are gone the id query returns nothing and all three deletes match
// zero documents. Every call is guarded against a missing index/alias
// (ignore_unavailable / allow_no_indices / existsAlias) so a fresh
// environment that never held this data doesn't error.
const CONTENT_ALIAS = `${OPENSEARCH_INDEX || 'user_integration_content'}_alias`;
const CONTENT_CHUNKS_ALIAS = `${
  OPENSEARCH_INDEX || 'user_integration_content'
}_chunks_alias`;
// Matches every embedding_config's vector index at once - same wildcard the
// embedding service uses for cross-config deletes (see
// embedding-opensearch.service.ts). Vector chunk docs carry no
// integrationDomain, only userIntegrationId.
const EMBEDDING_CHUNK_INDEX_WILDCARD = 'embedding_chunks_*';

const DOMAIN = 'experiment-wikipedia-ingestion';

export default {
  name: '1794600000000-purge-experiment-wikipedia-ingestion',

  async up(client: Client): Promise<void> {
    // 1. Resolve the affected userIntegrationIds from the content index -
    //    the only OpenSearch index that carries both integrationDomain and
    //    userIntegrationId - BEFORE deleting those content docs in step 4.
    //    Skip if the alias doesn't exist yet (fresh environment).
    const userIntegrationIds: string[] = [];
    const { body: contentAliasExists } = await client.indices.existsAlias({
      name: CONTENT_ALIAS,
    });
    if (contentAliasExists) {
      const { body: aggResult } = await client.search({
        index: CONTENT_ALIAS,
        size: 0,
        body: {
          query: { term: { integrationDomain: DOMAIN } },
          aggs: {
            userIntegrationIds: {
              // 10000 is the default terms-aggregation ceiling and far more
              // than the handful of user-integrations this experiment ever
              // had; a single experiment integration realistically produces
              // one or two.
              // The v3 client's generated TermsAggregationFields type
              // leaves out `field` (an opensearch-api-specification gap);
              // the request itself is valid.
              terms: {
                field: 'userIntegrationId',
                size: 10000,
              } as Types.Common_Aggregations.TermsAggregationFields,
            },
          },
        },
      });

      const userIntegrationIdsAgg = aggResult?.aggregations
        ?.userIntegrationIds as Types.Common_Aggregations.StringTermsAggregate;
      const buckets = (userIntegrationIdsAgg?.buckets ??
        []) as Types.Common_Aggregations.StringTermsBucket[];
      for (const bucket of buckets) {
        userIntegrationIds.push(bucket.key);
      }
    }

    // 2. Delete the vector chunk documents for those user-integrations
    //    across every embedding_chunks_* index. Only runs when there are
    //    ids to target (a terms query on an empty list matches nothing, but
    //    skipping avoids a pointless cluster call on every boot).
    if (userIntegrationIds.length > 0) {
      await client.deleteByQuery({
        index: EMBEDDING_CHUNK_INDEX_WILDCARD,
        body: { query: { terms: { userIntegrationId: userIntegrationIds } } },
        refresh: true,
        // Tolerate zero matching indices / an in-flight write touching the
        // same doc, same as the embedding service's own cross-config delete.
        ignore_unavailable: true,
        allow_no_indices: true,
        conflicts: 'proceed',
      } as any);
    }

    // 3. Delete the content-chunks documents by domain (guard: the
    //    chunk-based index may not exist in every environment yet).
    const { body: chunksAliasExists } = await client.indices.existsAlias({
      name: CONTENT_CHUNKS_ALIAS,
    });
    if (chunksAliasExists) {
      await client.deleteByQuery({
        index: CONTENT_CHUNKS_ALIAS,
        body: { query: { term: { integrationDomain: DOMAIN } } },
        refresh: true,
        conflicts: 'proceed',
      } as any);
    }

    // 4. Finally delete the content documents themselves, now that step 1
    //    has already read every userIntegrationId it needed from them.
    if (contentAliasExists) {
      await client.deleteByQuery({
        index: CONTENT_ALIAS,
        body: { query: { term: { integrationDomain: DOMAIN } } },
        refresh: true,
        conflicts: 'proceed',
      } as any);
    }
  },

  async down(): Promise<void> {
    // Irreversible: the purged documents are gone and cannot be
    // reconstructed (the integration's code no longer exists to re-ingest
    // them either). A no-op down() is consistent with the Postgres side of
    // this purge and with this directory's forward-only data migrations.
  },
} satisfies OpenSearchMigrationInterface;
