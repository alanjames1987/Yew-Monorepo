import { env } from '../lib/env';
import { newPostgresClient } from '../lib/postgres-client';
import { newOpenSearchClient, INDEX } from '../lib/opensearch-client';

const MAX_BATCH_BYTES = 2 * 1024 * 1024; // same 413-avoidance as copy-from-user.ts

interface ContentRow {
  id: string;
  user_id: string;
  user_integration_id: string;
  integration_domain: string;
  integration_version: string | null;
  content: Record<string, unknown>;
  content_size: number | null;
  external_id: string | null;
  external_timestamp: Date | null;
  searchable_text: string | null;
  created_at: Date;
  updated_at: Date;
}

/**
 * Rebuilds OpenSearch documents directly from Postgres - the source of
 * truth - for the EXISTING index/mapping (no mapping change, just a
 * same-shape overwrite by id). Talks to Postgres/OpenSearch directly
 * rather than through a backend endpoint, same as every other script in
 * this lab project (see copy-from-user.ts) - there is no backend reindex
 * endpoint for the plain-text content index today (only
 * POST /v1/user-integration-embedding-config/reindex/:id for the vector
 * index), and this project intentionally doesn't add one (see the
 * conversation this was built in - lab-only, not backend infra).
 *
 * This is the general "push corrected Postgres content into OpenSearch"
 * mechanism - useful right after backfill-identities.ts, and later for the
 * indexing knobs (bm25-length-norm, passage-chunking) once those stop
 * being stubs, though a mapping CHANGE would additionally need a new
 * index/alias rather than an in-place overwrite like this.
 *
 * Usage: ts-node reindex-from-postgres.ts [userId] [domain]
 *   userId defaults to the test user; domain optionally restricts to one
 *   integration domain (e.g. "gmail").
 */
async function main() {
  const userId = process.argv[2] || env.testUserId;
  const domain = process.argv[3];
  if (!userId) {
    throw new Error('No userId given and TEST_USER_ID is not set in .env');
  }

  const pg = newPostgresClient();
  await pg.connect();
  const os = newOpenSearchClient();

  const { rows } = await pg.query<ContentRow>(
    domain
      ? `SELECT id, user_id, user_integration_id, integration_domain, integration_version, content, content_size,
                external_id, external_timestamp, searchable_text, created_at, updated_at
         FROM user_integration_content WHERE user_id = $1 AND integration_domain = $2 AND deleted_at IS NULL`
      : `SELECT id, user_id, user_integration_id, integration_domain, integration_version, content, content_size,
                external_id, external_timestamp, searchable_text, created_at, updated_at
         FROM user_integration_content WHERE user_id = $1 AND deleted_at IS NULL`,
    domain ? [userId, domain] : [userId],
  );

  console.log(`Reindexing ${rows.length} rows for user ${userId}${domain ? ` (domain=${domain})` : ''} into ${INDEX}...`);

  let cursor = 0;
  let done = 0;
  while (cursor < rows.length) {
    const batch: ContentRow[] = [];
    let batchBytes = 0;
    while (cursor < rows.length) {
      const row = rows[cursor];
      const rowBytes = JSON.stringify(row.content).length;
      if (batch.length && batchBytes + rowBytes > MAX_BATCH_BYTES) break;
      batch.push(row);
      batchBytes += rowBytes;
      cursor++;
    }

    const bulkBody = batch.flatMap((row) => [
      { index: { _index: INDEX, _id: row.id } },
      {
        userId: row.user_id,
        userIntegrationId: row.user_integration_id,
        integrationDomain: row.integration_domain,
        integrationVersion: row.integration_version,
        content: row.content,
        contentSize: row.content_size,
        externalId: row.external_id,
        externalTimestamp: row.external_timestamp,
        searchableText: row.searchable_text,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      },
    ]);

    const res = await os.bulk({ body: bulkBody });
    if (res.body.errors) {
      const firstError = (res.body.items as Array<{ index?: { error?: unknown } }>).find((i) => i.index?.error);
      throw new Error(`OpenSearch bulk reindex had errors: ${JSON.stringify(firstError)}`);
    }

    done += batch.length;
    console.log(`  reindexed ${done}/${rows.length} (batch: ${batch.length} rows, ${(batchBytes / 1024).toFixed(0)}KB)`);
  }

  await pg.end();
  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
