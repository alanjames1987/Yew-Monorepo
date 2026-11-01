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

const EXPECTED_MAPPING = {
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
};

// The fields a wrong mapping has actually broken in practice (2026-10-30
// incident - see plans/elasticsearch-relevance-tuning.md): userId mapped
// as `text` instead of `keyword` makes every `term` filter in
// search.service.ts silently match nothing, for every user, for every
// query, with no error anywhere. That happened because this index got
// auto-created by Elasticsearch's default "create on first write"
// behavior - triggered by a first write landing before this migration's
// own create call ever ran - with a mapping dynamically inferred from
// whatever document happened to be written first, instead of the
// explicit mapping below. Checked on every boot, not just at creation
// time, so a repeat of that race fails loudly here instead of silently
// breaking search with zero errors anywhere, the way it did last time.
function assertMappingMatches(
  liveProperties: Record<string, any>,
  index: string,
): void {
  const liveUserIdType = liveProperties?.userId?.type;
  const liveTitleAnalyzer =
    liveProperties?.content?.properties?.title?.analyzer;

  if (liveUserIdType !== 'keyword' || liveTitleAnalyzer !== 'english') {
    throw new Error(
      `Elasticsearch index "${index}" exists but its mapping doesn't match ` +
        `what search.service.ts expects (userId: "${liveUserIdType}", ` +
        `expected "keyword"; content.title analyzer: "${liveTitleAnalyzer}", ` +
        `expected "english"). This is the exact shape of the 2026-10-30 ` +
        `incident: the index was auto-created by a write landing before ` +
        `this migration ran, with a dynamically-inferred mapping instead ` +
        `of the real one - every term-filtered search query against it ` +
        `silently returns zero results, no error anywhere. Re-running ` +
        `this migration will NOT fix an already-existing wrong mapping - ` +
        `it only creates the index/alias if missing. Needs a manual ` +
        `create-new-index-and-reindex-and-swap-alias (see ` +
        `es-migration.interface.ts), not a boot-time auto-fix.`,
    );
  }
}

export default {
  name: '1793367900000-create-user-integration-content-mapping',

  async up(client: Client): Promise<void> {
    // A real index already occupying the alias's literal name (rather
    // than a real alias, or nothing) is the other half of the same
    // incident - putAlias() below would otherwise fail on that name
    // collision with an opaque Elasticsearch error instead of a clear
    // one.
    const aliasNameTakenByRealIndex = await client.indices.exists({
      index: ALIAS,
    });
    if (aliasNameTakenByRealIndex) {
      const existingMapping = await client.indices.getMapping({
        index: ALIAS,
      });
      // Throws with the specific userId/analyzer mismatch if the mapping
      // is actually wrong (the real-world case, every time so far).
      assertMappingMatches(existingMapping[ALIAS]?.mappings?.properties, ALIAS);
      // Mapping happened to match anyway - still a name collision that
      // would make putAlias() below fail with an opaque error, so still
      // worth failing clearly here instead.
      throw new Error(
        `"${ALIAS}" is a real Elasticsearch index, not an alias - ` +
          `putAlias() would fail on this name collision. Needs a manual ` +
          `create-new-index-and-reindex-and-swap-alias (see ` +
          `es-migration.interface.ts), not a boot-time auto-fix.`,
      );
    }

    const indexExists = await client.indices.exists({ index: INDEX });
    if (!indexExists) {
      await client.indices.create({
        index: INDEX,
        mappings: EXPECTED_MAPPING as any,
      });
    } else {
      const existingMapping = await client.indices.getMapping({
        index: INDEX,
      });
      assertMappingMatches(existingMapping[INDEX]?.mappings?.properties, INDEX);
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
