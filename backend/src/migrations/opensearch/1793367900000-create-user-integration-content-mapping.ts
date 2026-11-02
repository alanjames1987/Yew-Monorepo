import { Client } from '@opensearch-project/opensearch';

import { OpenSearchMigrationInterface } from './opensearch-migration.interface';
import { OPENSEARCH_INDEX } from '../../common/config/secrets';

// Fresh baseline, replaced in place again (same convention as the v2
// rewrite this file replaced: pre-launch, no live data to preserve, so a
// fresh-baseline replacement is simpler than stacking a new timestamped
// migration - see opensearch-migration.interface.ts for when the
// create-new-index-and-swap-alias pattern below actually matters: once
// there IS live data, which there isn't yet). This version folds in two
// changes landing together: the Elasticsearch -> OpenSearch engine swap,
// and the new `content.identities` field (exact-match sender/recipient/
// organizer/participant values - see BaseContent.identities). Index name
// still goes through an alias, not a bare name, so a future mapping
// change can repeat this same create-new-index-and-swap-alias pattern
// without ever mutating a live index in place.
const INDEX = `${OPENSEARCH_INDEX || 'user_integration_content'}_v3`;
const ALIAS = `${OPENSEARCH_INDEX || 'user_integration_content'}_alias`;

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
        // Exact-match identity values (email addresses today) -
        // BaseContent.identities. `nested`, not a flat object-array:
        // a plain object-array mapping flattens all `value`s and all
        // `role`s into two separate lists, losing which value paired
        // with which role on a given array element - and a single
        // Gmail message always has one `sender` + N `recipient`s
        // coexisting on one document, not a hypothetical edge case.
        // `value`/`role` are both `keyword` - exact match only, no
        // analyzer, which is the entire reason this field exists
        // (an analyzed field splits "boss@example.com" into
        // "boss"/"example"/"com", see search.service.ts). `value`
        // is lowercased at write time (see BaseContent.identities /
        // Gmail's and Calendar's toContent()) for case-insensitive
        // matching - this mapping doesn't apply its own normalizer,
        // the write path is the single source of truth for casing.
        identities: {
          type: 'nested',
          properties: {
            value: { type: 'keyword' },
            role: { type: 'keyword' },
          },
        },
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
// incident on the old Elasticsearch cluster - see project memory on the
// ES migration-ledger incident): userId mapped as `text` instead of
// `keyword` makes every `term` filter in search.service.ts silently
// match nothing, for every user, for every query, with no error
// anywhere. That happened because the index got auto-created by
// Elasticsearch's default "create on first write" behavior - triggered
// by a first write landing before this migration's own create call ever
// ran - with a mapping dynamically inferred from whatever document
// happened to be written first, instead of the explicit mapping below.
// Checked on every boot, not just at creation time, so a repeat of that
// race fails loudly here instead of silently breaking search with zero
// errors anywhere, the way it did last time. Also checks `identities` is
// present with the right nested shape, now that it's load-bearing for
// identity-aware search (see search.service.ts) rather than a cosmetic
// field a dynamic mapping could plausibly get "close enough" by accident.
function assertMappingMatches(
  liveProperties: Record<string, any>,
  index: string,
): void {
  const liveUserIdType = liveProperties?.userId?.type;
  const liveTitleAnalyzer =
    liveProperties?.content?.properties?.title?.analyzer;
  const liveIdentitiesType =
    liveProperties?.content?.properties?.identities?.type;
  const liveIdentitiesValueType =
    liveProperties?.content?.properties?.identities?.properties?.value?.type;

  if (
    liveUserIdType !== 'keyword' ||
    liveTitleAnalyzer !== 'english' ||
    liveIdentitiesType !== 'nested' ||
    liveIdentitiesValueType !== 'keyword'
  ) {
    throw new Error(
      `OpenSearch index "${index}" exists but its mapping doesn't match ` +
        `what search.service.ts expects (userId: "${liveUserIdType}", ` +
        `expected "keyword"; content.title analyzer: "${liveTitleAnalyzer}", ` +
        `expected "english"; content.identities type: "${liveIdentitiesType}", ` +
        `expected "nested" with a "keyword" value sub-field, got ` +
        `"${liveIdentitiesValueType}"). This is the same shape of failure ` +
        `as the 2026-10-30 incident: the index was auto-created by a write ` +
        `landing before this migration ran, with a dynamically-inferred ` +
        `mapping instead of the real one - every term-filtered search ` +
        `query against it silently returns zero results, no error ` +
        `anywhere. Re-running this migration will NOT fix an ` +
        `already-existing wrong mapping - it only creates the index/alias ` +
        `if missing. Needs a manual create-new-index-and-reindex-and-` +
        `swap-alias (see opensearch-migration.interface.ts), not a ` +
        `boot-time auto-fix.`,
    );
  }
}

export default {
  name: '1793367900000-create-user-integration-content-mapping',

  async up(client: Client): Promise<void> {
    // The OpenSearch client wraps every response in {body, statusCode,
    // headers} - unlike the Elasticsearch 8.x client this replaced,
    // which returned the body directly. Every indices.exists()/
    // getMapping()/existsAlias() call below needs `.body` to read the
    // actual value, not the envelope.
    //
    // existsAlias() must run (and be checked) before indices.exists()
    // on the same name: indices.exists({index: ALIAS}) returns true for
    // a *legitimate* alias too, not just a real index squatting that
    // name - and getMapping({index: ALIAS}) on a real alias keys its
    // response by the alias's underlying real index name, not by ALIAS
    // itself, so reading existingMapping[ALIAS] after this migration's
    // own first successful run always reads undefined and falsely
    // reports every field as missing. Checking existsAlias() first and
    // skipping the collision check entirely once it's true avoids that
    // false positive on every boot after the first.
    const { body: aliasExists } = await client.indices.existsAlias({
      name: ALIAS,
    });

    if (!aliasExists) {
      // A real index already occupying the alias's literal name (rather
      // than a real alias, or nothing) is the other half of the same
      // incident - putAlias() below would otherwise fail on that name
      // collision with an opaque OpenSearch error instead of a clear one.
      const { body: aliasNameTakenByRealIndex } = await client.indices.exists({
        index: ALIAS,
      });
      if (aliasNameTakenByRealIndex) {
        const { body: existingMapping } = await client.indices.getMapping({
          index: ALIAS,
        });
        // Throws with the specific mismatch if the mapping is actually
        // wrong (the real-world case, every time so far).
        assertMappingMatches(
          existingMapping[ALIAS]?.mappings?.properties,
          ALIAS,
        );
        // Mapping happened to match anyway - still a name collision that
        // would make putAlias() below fail with an opaque error, so still
        // worth failing clearly here instead.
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
