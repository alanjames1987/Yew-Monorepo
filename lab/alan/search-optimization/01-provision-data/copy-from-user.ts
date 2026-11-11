import { randomUUID } from 'crypto';
import { env } from '../lib/env';
import { newPostgresClient } from '../lib/postgres-client';
import { newOpenSearchClient, INDEX } from '../lib/opensearch-client';
import { getOrCreateTestIntegration } from '../lib/test-integration';

const DEFAULT_LIMIT_PER_DOMAIN = 5000;
// Byte-size-based, not row-count-based - a fixed row count (500) worked
// fine for gmail/ftp but hit a 413 Payload Too Large on crawler content,
// which carries full raw HTML in metadata and can be 100x the size of an
// email. Confirmed the hard way: that failed mid-batch, after the Postgres
// insert had already committed but before the OpenSearch bulk write - 500
// rows ended up in Postgres invisible to search, silently skipped by the
// idempotency check on every future re-run since it only looks at Postgres.
const MAX_BATCH_BYTES = 2 * 1024 * 1024;

interface ContentRow {
  id: string;
  user_integration_id: string;
  integration_domain: string;
  integration_version: string | null;
  content: Record<string, unknown>;
  content_size: number | null;
  external_id: string | null;
  external_timestamp: Date | null;
  searchable_text: string | null;
}

/**
 * Copies real content from any source user into the test user, across
 * every domain the source has - generic by design (not hardcoded to
 * Alan's account), per the ticket's "all domains" decision. No
 * anonymization - that's a deferred decision (see Trello epic step 2),
 * revisit before this data goes anywhere outside this homelab.
 *
 * Does NOT wait for the not-yet-built reindex API (Trello epic step 3) -
 * that's for rebuilding mappings/indexing strategy later. This script
 * dual-writes Postgres + OpenSearch directly with the same document shape
 * the real integration ingestion path produces, since copying existing
 * content doesn't need a mapping change to be searchable.
 *
 * Idempotent: re-running skips rows already copied (same source external_id
 * under the same test-user integration) rather than erroring or duplicating.
 */
async function main() {
  env.requireTestUser();
  const sourceUserId = process.argv[2];
  const limitPerDomain = Number(process.argv[3]) || DEFAULT_LIMIT_PER_DOMAIN;
  if (!sourceUserId) {
    throw new Error('Usage: ts-node copy-from-user.ts <sourceUserId> [limitPerDomain]');
  }

  const pg = newPostgresClient();
  await pg.connect();

  const { rows: domains } = await pg.query<{ integration_domain: string; count: string }>(
    `SELECT integration_domain, count(*) FROM user_integration_content WHERE user_id = $1 GROUP BY integration_domain`,
    [sourceUserId],
  );
  if (!domains.length) {
    console.log(`Source user ${sourceUserId} has no content - nothing to copy.`);
    await pg.end();
    return;
  }

  const os = newOpenSearchClient();

  for (const { integration_domain: domain, count } of domains) {
    console.log(`\n=== ${domain} (${count} available, copying up to ${limitPerDomain}) ===`);

    // One consolidated test-user integration per domain, reused across
    // runs (shared with generate-synthetic-content.ts).
    const { rows: sourceIntegration } = await pg.query(
      `SELECT integration_id FROM user_integration WHERE user_id = $1 AND integration_domain = $2 LIMIT 1`,
      [sourceUserId, domain],
    );
    const testIntegrationId = await getOrCreateTestIntegration(pg, domain, sourceIntegration[0]?.integration_id);
    console.log(`Using test-user integration ${testIntegrationId} for ${domain}`);

    // Skip external_ids already copied under this test integration - makes
    // re-running safe without relying on a DB-level conflict to catch it.
    const { rows: alreadyCopiedRows } = await pg.query(
      `SELECT external_id FROM user_integration_content WHERE user_integration_id = $1 AND external_id IS NOT NULL`,
      [testIntegrationId],
    );
    const alreadyCopied = new Set(alreadyCopiedRows.map((r) => r.external_id));

    const { rows: sourceRows } = await pg.query<ContentRow>(
      `SELECT id, user_integration_id, integration_domain, integration_version, content,
              content_size, external_id, external_timestamp, searchable_text
       FROM user_integration_content
       WHERE user_id = $1 AND integration_domain = $2
       ORDER BY random()
       LIMIT $3`,
      [sourceUserId, domain, limitPerDomain],
    );

    const toCopy = sourceRows.filter((r) => !r.external_id || !alreadyCopied.has(r.external_id));
    console.log(`${toCopy.length} of ${sourceRows.length} sampled rows are new (rest already copied)`);

    const mapRow = (row: ContentRow) => ({
      id: randomUUID(),
      userId: env.testUserId,
      userIntegrationId: testIntegrationId,
      integrationDomain: row.integration_domain,
      integrationVersion: row.integration_version,
      content: row.content,
      contentSize: row.content_size,
      externalId: row.external_id,
      externalTimestamp: row.external_timestamp,
      searchableText: row.searchable_text,
    });

    let copiedCount = 0;
    let cursor = 0;
    while (cursor < toCopy.length) {
      const batch: Array<ReturnType<typeof mapRow>> = [];
      let batchBytes = 0;
      // At least one row always goes in, even if it alone exceeds
      // MAX_BATCH_BYTES (a single huge crawler page) - otherwise this
      // loop would spin forever never making progress on that row.
      while (cursor < toCopy.length) {
        const mapped = mapRow(toCopy[cursor]);
        const rowBytes = JSON.stringify(mapped.content).length;
        if (batch.length && batchBytes + rowBytes > MAX_BATCH_BYTES) break;
        batch.push(mapped);
        batchBytes += rowBytes;
        cursor++;
      }

      // OpenSearch first, then Postgres - if this bulk call fails, nothing
      // commits to Postgres for this batch, so a re-run naturally retries
      // the whole batch instead of leaving Postgres rows the idempotency
      // check would then permanently treat as "already done." (A failure
      // the other way around - OpenSearch ok, Postgres fails - just leaves
      // a duplicate doc on retry, which is visible and easy to clean up;
      // not symmetric with the invisible-forever failure mode this
      // replaces.)
      const bulkBody = batch.flatMap((b) => [
        { index: { _index: INDEX, _id: b.id } },
        {
          userId: b.userId,
          userIntegrationId: b.userIntegrationId,
          integrationDomain: b.integrationDomain,
          integrationVersion: b.integrationVersion,
          content: b.content,
          contentSize: b.contentSize,
          externalId: b.externalId,
          externalTimestamp: b.externalTimestamp,
          searchableText: b.searchableText,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ]);
      await os.bulk({ body: bulkBody });

      const COLS_PER_ROW = 10;
      const values: unknown[] = [];
      const valuePlaceholders = batch
        .map((b, idx) => {
          const base = idx * COLS_PER_ROW;
          values.push(
            b.id, b.userId, b.userIntegrationId, b.integrationDomain, b.integrationVersion,
            JSON.stringify(b.content), b.contentSize, b.externalId, b.externalTimestamp, b.searchableText,
          );
          const placeholders = Array.from({ length: COLS_PER_ROW }, (_, c) => `$${base + c + 1}`).join(', ');
          return `(${placeholders})`;
        })
        .join(', ');

      await pg.query(
        `INSERT INTO user_integration_content
           (id, user_id, user_integration_id, integration_domain, integration_version, content, content_size, external_id, external_timestamp, searchable_text)
         VALUES ${valuePlaceholders}`,
        values,
      );

      copiedCount += batch.length;
      console.log(`  copied ${copiedCount}/${toCopy.length} (batch: ${batch.length} rows, ${(batchBytes / 1024).toFixed(0)}KB)`);
    }
  }

  await pg.end();
  console.log('\nDone.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
