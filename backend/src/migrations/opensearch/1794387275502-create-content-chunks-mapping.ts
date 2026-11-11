import { Client } from '@opensearch-project/opensearch';

import { OpenSearchMigrationInterface } from './opensearch-migration.interface';
import { OPENSEARCH_INDEX } from '../../common/config/secrets';

// New, separate index for the chunk-based BM25 rearchitecture (see the
// Trello epic: chunk-based BM25 + OpenSearch collapse + RRF fusion) - does
// NOT replace or touch the existing user_integration_content index/alias,
// which stays live and queryable until the new chunk-based query path is
// built, tested via the eval harness, and proven at least as good. Behind
// an alias from day one, same reasoning as the content index: a future
// mapping change (e.g. a different analyzer, a different chunking
// strategy) can repeat the create-new-index-and-swap-alias pattern without
// ever mutating a live index in place.
const INDEX = `${OPENSEARCH_INDEX || 'user_integration_content'}_chunks_v1`;
const ALIAS = `${OPENSEARCH_INDEX || 'user_integration_content'}_chunks_alias`;

// Each chunk is its own top-level document carrying a `contentId`
// back-pointer to the parent UserIntegrationContent row - the SAME
// storage shape the existing vector-embedding chunk index already uses
// (see embedding-opensearch.service.ts), deliberately not a `nested`
// sub-object under the parent content document. This is what lets
// OpenSearch's `collapse` feature do chunk-to-document reassembly at
// query time (collapse requires a flat, single-valued keyword field to
// group on - nested objects don't support it) instead of the hand-rolled
// `seenContentIds` JS loop the vector path uses today.
//
// `chunkType` distinguishes a generic overlapping-window prose chunk from
// an extracted-entity chunk (email/phone/url/address) - one unified index
// for both, rather than separate indices per type, so collapse behaves
// identically regardless of which kind of chunk matched. Deliberately has
// no `role` field (unlike BaseContent.identities) - generic entity
// extraction has no concept of sender/recipient/organizer, it just finds
// an email-shaped (or phone/url/address-shaped) substring wherever it
// appears in the text.
const EXPECTED_MAPPING = {
  properties: {
    contentId: { type: 'keyword' },
    userId: { type: 'keyword' },
    userIntegrationId: { type: 'keyword' },
    integrationDomain: { type: 'keyword' },
    // 'prose' | 'email' | 'phone' | 'url' | 'address'
    chunkType: { type: 'keyword' },
    chunkIndex: { type: 'integer' },
    chunkStart: { type: 'integer' },
    chunkEnd: { type: 'integer' },
    // The only field actually meant for full-text relevance - english
    // analyzer, same choice as content.title/body on the content index.
    chunkText: { type: 'text', analyzer: 'english' },
    createdAt: { type: 'date' },
    updatedAt: { type: 'date' },
  },
};

// Same shape of failure this guards against as the content index's own
// assertMappingMatches (see create-user-integration-content-mapping.ts):
// an index auto-created by a write landing before this migration runs
// gets a dynamically-inferred mapping instead of the real one, and every
// term/keyword-filtered query against it silently returns wrong results
// with no error anywhere. Checked on every boot, not just at creation.
function assertMappingMatches(
  liveProperties: Record<string, any>,
  index: string,
): void {
  const liveContentIdType = liveProperties?.contentId?.type;
  const liveChunkTypeType = liveProperties?.chunkType?.type;
  const liveChunkTextAnalyzer = liveProperties?.chunkText?.analyzer;

  if (
    liveContentIdType !== 'keyword' ||
    liveChunkTypeType !== 'keyword' ||
    liveChunkTextAnalyzer !== 'english'
  ) {
    throw new Error(
      `OpenSearch index "${index}" exists but its mapping doesn't match ` +
        `what the chunk-based search path expects (contentId: ` +
        `"${liveContentIdType}", expected "keyword"; chunkType: ` +
        `"${liveChunkTypeType}", expected "keyword"; chunkText analyzer: ` +
        `"${liveChunkTextAnalyzer}", expected "english"). Re-running this ` +
        `migration will NOT fix an already-existing wrong mapping - it ` +
        `only creates the index/alias if missing. Needs a manual ` +
        `create-new-index-and-reindex-and-swap-alias (see ` +
        `opensearch-migration.interface.ts), not a boot-time auto-fix.`,
    );
  }
}

export default {
  name: '1794387275502-create-content-chunks-mapping',

  async up(client: Client): Promise<void> {
    // Same existsAlias()-before-indices.exists() ordering and same
    // alias-name-collision guard as the content index migration - see
    // that file's comments for why the ordering matters.
    const { body: aliasExists } = await client.indices.existsAlias({
      name: ALIAS,
    });

    if (!aliasExists) {
      const { body: aliasNameTakenByRealIndex } = await client.indices.exists({
        index: ALIAS,
      });
      if (aliasNameTakenByRealIndex) {
        const { body: existingMapping } = await client.indices.getMapping({
          index: ALIAS,
        });
        assertMappingMatches(
          existingMapping[ALIAS]?.mappings?.properties,
          ALIAS,
        );
        throw new Error(
          `"${ALIAS}" is a real OpenSearch index, not an alias - ` +
            `putAlias() would fail on this name collision. Needs a manual ` +
            `create-new-index-and-reindex-and-swap-alias (see ` +
            `opensearch-migration.interface.ts), not a boot-time auto-fix.`,
        );
      }
    }

    const { body: indexExists } = await client.indices.exists({
      index: INDEX,
    });
    if (!indexExists) {
      await client.indices.create({
        index: INDEX,
        body: { mappings: EXPECTED_MAPPING as any },
      });
    } else {
      const { body: existingMapping } = await client.indices.getMapping({
        index: INDEX,
      });
      assertMappingMatches(existingMapping[INDEX]?.mappings?.properties, INDEX);
    }

    if (!aliasExists) {
      await client.indices.putAlias({ index: INDEX, name: ALIAS });
    }
  },

  async down(client: Client): Promise<void> {
    const { body: aliasExists } = await client.indices.existsAlias({
      name: ALIAS,
    });
    if (aliasExists) {
      await client.indices.deleteAlias({ index: INDEX, name: ALIAS });
    }
  },
} satisfies OpenSearchMigrationInterface;
