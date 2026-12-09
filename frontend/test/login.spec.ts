import { test, expect } from '@playwright/test';
import { Client } from 'pg';
import * as argon2 from 'argon2';

// Trello ioOIGM1v - full-stack frontend tests. These run against the real
// backend (see the frontend-tests workflow) and manage data directly in
// Postgres, the same way the backend e2e tests use App.clearDatabase().
//
// Atomicity: beforeEach TRUNCATEs so every test starts from an empty DB,
// and each test sets up exactly the data it needs. The backend is always in
// 'homelab' deployment mode, so with no users it reports canCreateFirstUser
// = true and login.svelte redirects /#/login -> /#/bootstrap.

// Login test's user. Email is pre-normalized (lowercase, no whitespace) to
// match UserEntity's email transformer, since a direct INSERT bypasses it.
// Password >= 8 chars (UserEntity @MinLength).
const LOGIN_EMAIL = 'playwright-login@example.com';
const LOGIN_PASSWORD = 'Passw0rd!23';

// A distinct user created through the bootstrap UI - deliberately NOT the
// login user, so that test stays self-contained.
const BOOTSTRAP_EMAIL = 'playwright-bootstrap@example.com';
const BOOTSTRAP_PASSWORD = 'Boot5trap!23';

// Same connection env the backend reads (see the frontend-tests workflow).
function createDbClient(): Client {
  return new Client({
    host: process.env.POSTGRES_URL ?? 'localhost',
    port: Number(process.env.POSTGRES_PORT ?? 5432),
    user: process.env.POSTGRES_USERNAME ?? 'postgres',
    password: process.env.POSTGRES_PASSWORD ?? 'postgres',
    database: process.env.POSTGRES_DB ?? 'yew_test',
  });
}

let db: Client;

// Insert a user exactly like the backend's UserEntity hashPassword hook
// (argon2.hash of the plaintext). id / name / timestamps take column
// defaults.
async function seedUser(email: string, plainPassword: string): Promise<void> {
  const hashedPassword = await argon2.hash(plainPassword);
  await db.query('INSERT INTO "user" (email, password) VALUES ($1, $2)', [
    email,
    hashedPassword,
  ]);
}

test.beforeAll(async () => {
  db = createDbClient();
  await db.connect();
});

test.afterAll(async () => {
  await db.end();
});

test.beforeEach(async () => {
  // Clean slate per test (cascades from "user" and "organization"); each
  // test seeds its own.
  await db.query(
    'TRUNCATE TABLE "user", "organization" RESTART IDENTITY CASCADE',
  );
});

test('login page redirects to bootstrap when no users exist', async ({
  page,
}) => {
  await page.goto('/#/login');

  // No users -> canCreateFirstUser, so login.svelte sends us to bootstrap,
  // which starts with the organization since there is none yet.
  await expect(page).toHaveURL(/#\/bootstrap/);
  await expect(
    page.getByRole('button', { name: 'Create Organization' }),
  ).toBeVisible();
});

test('a seeded user can log in', async ({ page }) => {
  await seedUser(LOGIN_EMAIL, LOGIN_PASSWORD);

  await page.goto('/#/login');
  await page.getByPlaceholder('Email').fill(LOGIN_EMAIL);
  await page.getByPlaceholder('Password').fill(LOGIN_PASSWORD);
  await page.getByRole('button', { name: 'Log In' }).click();

  // Logged in: routed off the login page and the authenticated sidebar
  // (its Search link) renders.
  await expect(page).not.toHaveURL(/#\/login/);
  await expect(
    page.locator('a[data-sidebar="menu-button"][href="/#/search"]'),
  ).toBeVisible();
});

test('the bootstrap page creates the organization, then the first user', async ({
  page,
}) => {
  await page.goto('/#/bootstrap');

  await expect(page.getByTestId('bootstrap-step')).toHaveText('Step 1 of 2');
  await page.getByPlaceholder('Organization name').fill('Playwright Org');
  await page.getByRole('button', { name: 'Create Organization' }).click();

  await expect(page.getByTestId('bootstrap-step')).toHaveText('Step 2 of 2');

  await page.getByPlaceholder('Name (optional)').fill('Playwright Bootstrap');
  await page.getByPlaceholder('Email').fill(BOOTSTRAP_EMAIL);
  await page
    .getByPlaceholder('Password', { exact: true })
    .fill(BOOTSTRAP_PASSWORD);
  await page.getByPlaceholder('Confirm Password').fill(BOOTSTRAP_PASSWORD);
  await page.getByRole('button', { name: 'Create First User' }).click();

  // On success the bootstrap page routes to login (it does not auto-log-in).
  await expect(page).toHaveURL(/#\/login/);

  // And the user actually exists in Postgres now.
  const result = await db.query(
    'SELECT COUNT(*)::int AS count FROM "user" WHERE email = $1',
    [BOOTSTRAP_EMAIL],
  );
  expect(result.rows[0].count).toBe(1);

  // In the new organization, on its Admins team, which holds every
  // permission
  const grants = await db.query(
    `SELECT o.name AS organization, t.name AS team, g.permission
     FROM team_grant g
     JOIN team t ON t.id = g.team_id
     JOIN team_user tu ON tu.team_id = t.id
     JOIN "organization" o ON o.id = t.organization_id
     JOIN "user" u ON u.id = tu.user_id
     WHERE u.email = $1 AND g.permission = '*'`,
    [BOOTSTRAP_EMAIL],
  );
  expect(grants.rows).toEqual([
    { organization: 'Playwright Org', team: 'Admins', permission: '*' },
  ]);
});

test('the bootstrap page skips to the user when the organization exists', async ({
  page,
}) => {
  await db.query(
    `INSERT INTO "organization" (name, is_default) VALUES ('Existing', true)`,
  );
  await db.query(
    `INSERT INTO "team" (organization_id, name, is_default)
     SELECT id, 'Main', true FROM "organization"`,
  );

  await page.goto('/#/bootstrap');

  await expect(page.getByTestId('bootstrap-step')).toHaveText('Step 2 of 2');
  await expect(
    page.getByRole('button', { name: 'Create First User' }),
  ).toBeVisible();
});
