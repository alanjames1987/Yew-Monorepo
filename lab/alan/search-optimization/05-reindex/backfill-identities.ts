import { env } from '../lib/env';
import { newPostgresClient } from '../lib/postgres-client';
import { gmailIdentitiesFromMetadata, calendarIdentitiesFromMetadata, Identity } from '../lib/identity-backfill';

const DOMAINS = ['gmail', 'google-calendar'] as const;

function sameIdentities(a: Identity[], b: Identity[]): boolean {
  return a.length === b.length && JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Fixes the "identities only ever store the bare email, never the display
 * name" bug (see search.service.ts's exact-match `term` query on
 * content.identities.value) for content ALREADY sitting in Postgres -
 * re-syncing from Gmail/Calendar's live APIs isn't needed, since the
 * display names are already captured in content.metadata (gmail's raw
 * from/to/cc headers; calendar's organizer/attendee displayName), just
 * never carried into identities. See lib/identity-backfill.ts for the
 * (deliberately duplicated) parsing logic this reuses from the real fix in
 * backend/src/integration/{gmail,google-calendar}/src/main.ts.
 *
 * Postgres only - does NOT touch OpenSearch. Run reindex-from-postgres.ts
 * afterwards to mirror the fix into the live index.
 *
 * Dry-run by default (reports how many rows WOULD change); pass "apply" as
 * the second argument to actually write.
 *
 * Usage: ts-node backfill-identities.ts [userId] [apply]
 *   userId defaults to the test user - pass Alan's real user id explicitly
 *   once the test-user run has been validated against the eval loop.
 */
async function main() {
  const userId = process.argv[2] || env.testUserId;
  const apply = process.argv[3] === 'apply';
  if (!userId) {
    throw new Error('No userId given and TEST_USER_ID is not set in .env');
  }

  const pg = newPostgresClient();
  await pg.connect();

  for (const domain of DOMAINS) {
    const { rows } = await pg.query<{ id: string; content: Record<string, any> }>(
      `SELECT id, content FROM user_integration_content WHERE user_id = $1 AND integration_domain = $2 AND deleted_at IS NULL`,
      [userId, domain],
    );

    let changed = 0;
    for (const row of rows) {
      const newIdentities =
        domain === 'gmail'
          ? gmailIdentitiesFromMetadata(row.content.metadata || {})
          : calendarIdentitiesFromMetadata(row.content.metadata || {});

      if (sameIdentities(row.content.identities || [], newIdentities)) continue;
      changed++;

      if (apply) {
        const newContent = { ...row.content, identities: newIdentities };
        await pg.query(`UPDATE user_integration_content SET content = $1, updated_at = now() WHERE id = $2`, [
          JSON.stringify(newContent),
          row.id,
        ]);
      }
    }

    console.log(
      `${domain}: ${changed}/${rows.length} rows ${apply ? 'updated' : 'would change (dry run - pass "apply" as the second arg to write)'}`,
    );
  }

  await pg.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
