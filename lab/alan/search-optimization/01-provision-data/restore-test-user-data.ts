import * as fs from 'fs';
import { env } from '../lib/env';
import { newPostgresClient } from '../lib/postgres-client';
import { newOpenSearchClient, INDEX } from '../lib/opensearch-client';

/**
 * Restores a backup produced by backup-test-user-data.ts. Deletes the test
 * user's existing rows/documents first - this is a full replace, not a
 * merge, so re-running provisioning from a known-good snapshot is
 * deterministic.
 */
async function main() {
  env.requireTestUser();
  const [postgresBackupPath, openSearchBackupPath] = process.argv.slice(2);
  if (!postgresBackupPath || !openSearchBackupPath) {
    throw new Error('Usage: ts-node restore-test-user-data.ts <postgres-backup.json> <opensearch-backup.json>');
  }

  const pg = newPostgresClient();
  await pg.connect();
  await pg.query('DELETE FROM user_integration_content WHERE user_id = $1', [env.testUserId]);
  const rows: Record<string, unknown>[] = JSON.parse(fs.readFileSync(postgresBackupPath, 'utf8'));
  for (const row of rows) {
    const columns = Object.keys(row);
    const values = columns.map((c) => row[c]);
    const placeholders = columns.map((_, i) => `$${i + 1}`).join(', ');
    await pg.query(
      `INSERT INTO user_integration_content (${columns.map((c) => `"${c}"`).join(', ')}) VALUES (${placeholders})`,
      values,
    );
  }
  await pg.end();
  console.log(`Postgres: restored ${rows.length} rows`);

  const os = newOpenSearchClient();
  await os.deleteByQuery({ index: INDEX, body: { query: { term: { userId: env.testUserId } } } });
  const docs: Array<{ _id: string; _source: unknown }> = JSON.parse(fs.readFileSync(openSearchBackupPath, 'utf8'));
  if (docs.length) {
    const body: Record<string, unknown>[] = docs.flatMap((d) => [{ index: { _index: INDEX, _id: d._id } }, d._source as Record<string, unknown>]);
    await os.bulk({ body });
  }
  console.log(`OpenSearch: restored ${docs.length} documents`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
