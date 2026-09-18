import { Client } from '@elastic/elasticsearch';

import { EsMigrationInterface } from './es-migration.interface';
import { ELASTICSEARCH_INDEX } from '../../common/config/secrets';

// The index this codebase has always written to has no explicit mapping
// - it was dynamically created from whatever the first-ever document
// looked like, which is how content.title/content.body/searchableText
// ended up on the default `standard` analyzer (no stopword filtering)
// instead of a deliberate choice. That's the root cause of the
// false-confidence text matches search-tuning found at the 417-doc scale
// (e.g. a stray "a" token in a boosted title field outscoring real
// relevance) - see lab/alan/search-tuning/eval-history.jsonl.
//
// Recomputed here exactly as elasticsearch-content.service.ts's
// USER_INTEGRATION_CONTENT_INDEX used to (before this migration's
// accompanying code change) rather than imported - AWS overrides
// ELASTICSEARCH_INDEX to "user_integration_content_aws" (homelab/other
// environments sharing the same ES cluster use their own override or
// the bare default), so hardcoding "user_integration_content" here would
// silently reindex nothing in production. NEW_INDEX/ALIAS are derived
// from this same resolved name, not hardcoded either, to preserve that
// per-environment namespacing instead of colliding across environments
// on one shared cluster.
const OLD_INDEX = ELASTICSEARCH_INDEX || 'user_integration_content';
const NEW_INDEX = `${OLD_INDEX}_v2`;

// Deliberately a new name, not a reused/renamed OLD_INDEX - lets this
// migration copy data into the new mapping without ever deleting or
// touching the live index mid-migration. OLD_INDEX is left orphaned
// after cutover (manual cleanup later, once nobody needs a rollback),
// not deleted here. Code reads through this alias -
// elasticsearch-content.service.ts's USER_INTEGRATION_CONTENT_INDEX
// default changes to this value in the same commit as this migration.
const ALIAS = `${OLD_INDEX}_alias`;

export default {
  name: '1787888914493-create-user-integration-content-v2-mapping',

  async up(client: Client): Promise<void> {
    const newIndexExists = await client.indices.exists({ index: NEW_INDEX });
    if (!newIndexExists) {
      await client.indices.create({
        index: NEW_INDEX,
        mappings: {
          properties: {
            // Identifiers - only ever queried via exact term/terms
            // filters (see search.service.ts), never full-text searched.
            // Pure keyword, no analyzed `text` sibling - the dynamic
            // mapping default gave every string field both, which is
            // wasted analysis/storage for fields nothing ever searches
            // as text.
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
                // analyzer's none, so "a"/"the"/"to" etc. stop being
                // indexed as live, matchable tokens.
                title: { type: 'text', analyzer: 'english' },
                summary: { type: 'text', analyzer: 'english' },
                body: { type: 'text', analyzer: 'english' },
                // A URL - exact retrieval only, never analyzed text.
                source: { type: 'keyword' },
                // Free-form per-integration blob (BaseContent.metadata) -
                // no shared schema across integrations (crawler doesn't
                // emit the same keys Wikipedia's experiment integration
                // does, and nothing enforces any future integration
                // would either). enabled:false keeps it retrievable in
                // _source for API responses/display, but never indexed -
                // this is never a ranking input, see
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

    const oldIndexExists = await client.indices.exists({ index: OLD_INDEX });
    if (oldIndexExists) {
      await client.reindex({
        source: { index: OLD_INDEX },
        dest: { index: NEW_INDEX },
        refresh: true,
      });
    }

    const aliasExists = await client.indices.existsAlias({ name: ALIAS });
    if (!aliasExists) {
      await client.indices.putAlias({ index: NEW_INDEX, name: ALIAS });
    }
  },

  async down(client: Client): Promise<void> {
    // Only removes the alias - OLD_INDEX was never touched, and NEW_INDEX
    // is left in place (cheap to keep, in case of a re-forward), so this
    // is non-destructive. The actual behavior change also requires
    // redeploying the code that reads USER_INTEGRATION_CONTENT_INDEX back
    // to OLD_INDEX's name - same coupled code+index discipline as any
    // other migration here.
    const aliasExists = await client.indices.existsAlias({ name: ALIAS });
    if (aliasExists) {
      await client.indices.deleteAlias({ index: NEW_INDEX, name: ALIAS });
    }
  },
} satisfies EsMigrationInterface;
