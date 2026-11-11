import { env } from '../lib/env';
import { newPostgresClient } from '../lib/postgres-client';

/**
 * Creates the dedicated test user via POST /v1/user (unguarded - no
 * @UseGuards(AuthorizationGuard) on this route, unlike its sibling
 * endpoints), then logs in via POST /v1/user-session to get a real session
 * cookie. Prints both the new user's id and the cookie to paste into .env
 * as TEST_USER_ID / TEST_USER_SESSION_COOKIE - deliberately does not write
 * .env directly, so it never clobbers other values already set there.
 *
 * NOT using the `user:create` CLI command (docs/docs/backend/cli/list-of-commands.md) -
 * confirmed it's currently broken: CliModule manually re-declares
 * UserIntegrationContentService as a provider without also providing
 * OpenSearchContentService, which that service now depends on - a
 * pre-existing gap in the CLI module's wiring, not something to route
 * around quietly. The full app (this script's target) boots fine, so the
 * HTTP path doesn't hit it.
 *
 * Run this against the LOCAL backend (already pointed at real prod
 * Postgres/Redis per .env) - this writes a real row into prod Postgres,
 * and the login call needs the local backend already running so the
 * session lands in the real prod Redis too.
 */
async function main() {
  const email = env.testUserEmail || 'search-optimization@yewsearch.com';
  const password = process.argv[2];
  if (!password) {
    throw new Error('Usage: ts-node provision-test-user.ts <password>');
  }

  console.log(`Creating user ${email} via POST /v1/user...`);
  const createRes = await fetch(`${env.backendUrl}/v1/user`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, name: 'Search Optimization' }),
  });

  let userId: string | undefined;
  if (createRes.status === 409) {
    // Idempotent on purpose - a prior run can partially succeed (e.g. the
    // create call lands but the response never makes it back, which is
    // exactly what happened once while building this), so re-running
    // shouldn't hard-fail just because the user already exists.
    console.log('User already exists - looking up its id instead of failing.');
    const pg = newPostgresClient();
    await pg.connect();
    const { rows } = await pg.query('SELECT id FROM "user" WHERE email = $1', [email]);
    await pg.end();
    userId = rows[0]?.id;
  } else {
    const createBody = await createRes.json();
    if (!createRes.ok) throw new Error(`user creation failed ${createRes.status}: ${JSON.stringify(createBody)}`);
    userId = createBody?.result?.id;
  }
  if (!userId) throw new Error('Could not determine user id');
  console.log(`User id: ${userId}`);

  console.log('Logging in to get a session cookie...');
  const res = await fetch(`${env.backendUrl}/v1/user-session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`login failed ${res.status}: ${await res.text()}`);

  const setCookie = res.headers.get('set-cookie');
  const cookie = setCookie?.split(';')[0];
  if (!cookie) throw new Error('No Set-Cookie header in login response');

  console.log('\nAdd these to .env:\n');
  console.log(`TEST_USER_EMAIL=${email}`);
  console.log(`TEST_USER_ID=${userId}`);
  console.log(`TEST_USER_SESSION_COOKIE=${cookie}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
