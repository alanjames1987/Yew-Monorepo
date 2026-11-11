import * as fs from 'fs';
import * as path from 'path';
import { env } from '../lib/env';
import { newPostgresClient } from '../lib/postgres-client';
import { newOpenSearchClient, INDEX } from '../lib/opensearch-client';

const DATA_DIR = path.join(__dirname, '..', 'data');
const GOLDEN_SET_DIR = path.join(__dirname, '..', '02-golden-set');
const GOLDEN_SET_FILES = ['golden-set-pending.jsonl', 'golden-set.jsonl', 'held-out-set.jsonl'];

/**
 * Dumps everything for the test user so the whole provisioned corpus can be
 * restored without regenerating it from scratch - see ticket step 1.
 * Postgres: plain row dump of user_integration_content. OpenSearch: a
 * scroll-and-collect export of the same user's documents. Also copies the
 * golden/held-out sets - these are gitignored (real content copied from
 * Alan's account, no tracked home for them yet), so this backup is their
 * ONLY durability story right now, not an optional extra.
 */
async function main() {
  env.requireTestUser();
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');

  const pg = newPostgresClient();
  await pg.connect();
  const { rows } = await pg.query('SELECT * FROM user_integration_content WHERE user_id = $1', [env.testUserId]);
  await pg.end();
  fs.writeFileSync(path.join(DATA_DIR, `postgres-backup-${timestamp}.json`), JSON.stringify(rows, null, 2));
  console.log(`Postgres: backed up ${rows.length} rows`);

  const os = newOpenSearchClient();
  const docs: unknown[] = [];
  let response = await os.search({
    index: INDEX,
    scroll: '1m',
    body: { size: 1000, query: { term: { userId: env.testUserId } } },
  });
  while (response.body.hits.hits.length) {
    docs.push(...response.body.hits.hits);
    response = await os.scroll({ scroll_id: response.body._scroll_id, scroll: '1m' });
  }
  fs.writeFileSync(path.join(DATA_DIR, `opensearch-backup-${timestamp}.json`), JSON.stringify(docs, null, 2));
  console.log(`OpenSearch: backed up ${docs.length} documents`);

  const goldenSetBackupDir = path.join(DATA_DIR, `golden-set-backup-${timestamp}`);
  fs.mkdirSync(goldenSetBackupDir, { recursive: true });
  for (const file of GOLDEN_SET_FILES) {
    const src = path.join(GOLDEN_SET_DIR, file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(goldenSetBackupDir, file));
      console.log(`Golden set: backed up ${file}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
