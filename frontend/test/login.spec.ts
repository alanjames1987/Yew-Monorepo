import { test, expect, type Page } from '@playwright/test';
import { Client } from 'pg';
import { seedUser as seedInstalledUser } from './util/user.mock';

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

// A user the way a finished install has one: in the default organization,
// which they own. A user with no organization means first-run setup
// stopped halfway, and logging in sends them back to finish it.
async function seedUser(email: string, plainPassword: string): Promise<void> {
  await seedInstalledUser(db, email, plainPassword);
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
  // which starts with the first account
  await expect(page).toHaveURL(/#\/bootstrap/);
  await expect(page.getByTestId('bootstrap-step')).toHaveText('Step 1 of 2');
  await expect(
    page.getByRole('button', { name: 'Create First User' }),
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

async function fillFirstUser(page: Page) {
  await page.getByPlaceholder('Name (optional)').fill('Playwright Bootstrap');
  await page.getByPlaceholder('Email').fill(BOOTSTRAP_EMAIL);
  await page
    .getByPlaceholder('Password', { exact: true })
    .fill(BOOTSTRAP_PASSWORD);
  await page.getByPlaceholder('Confirm Password').fill(BOOTSTRAP_PASSWORD);
  await page.getByRole('button', { name: 'Create First User' }).click();
}

async function expectOwns(organization: string) {
  // The first account owns the organization it named, which is what lets
  // it do everything (Trello pdbQfza6)
  const owned = await db.query(
    `SELECT o.name AS organization FROM "organization" o
     JOIN "user" u ON u.id = o.owner_user_id
     WHERE u.email = $1`,
    [BOOTSTRAP_EMAIL],
  );
  expect(owned.rows).toEqual([{ organization }]);
}

test('the bootstrap page creates the first user, then their organization', async ({
  page,
}) => {
  await page.goto('/#/bootstrap');

  await expect(page.getByTestId('bootstrap-step')).toHaveText('Step 1 of 2');
  await fillFirstUser(page);

  // Creating the account logs it in, so naming the organization comes next
  await expect(page.getByTestId('bootstrap-step')).toHaveText('Step 2 of 2');
  await page.getByPlaceholder('Organization name').fill('Playwright Org');
  await page.getByRole('button', { name: 'Create Organization' }).click();

  // Done: straight into the app, logged in
  await expect(page).toHaveURL(/#\/search/);
  await expect(
    page.locator('a[data-sidebar="menu-button"][href="/#/search"]'),
  ).toBeVisible();
  await expectOwns('Playwright Org');
});

test('a first user who stopped before naming the organization finishes after logging in', async ({
  page,
}) => {
  await page.goto('/#/bootstrap');
  await fillFirstUser(page);
  await expect(page.getByTestId('bootstrap-step')).toHaveText('Step 2 of 2');

  // They leave before naming it, and come back later, logged out: a fresh
  // page load, not a hash change in the same page
  await page.context().clearCookies();
  await page.goto('about:blank');
  await page.goto('/#/bootstrap');
  await expect(page).toHaveURL(/#\/login/);

  await page.getByPlaceholder('Email').fill(BOOTSTRAP_EMAIL);
  await page.getByPlaceholder('Password').fill(BOOTSTRAP_PASSWORD);
  await page.getByRole('button', { name: 'Log In' }).click();

  await expect(page).toHaveURL(/#\/bootstrap/);
  await expect(page.getByTestId('bootstrap-step')).toHaveText('Step 2 of 2');
  await page.getByPlaceholder('Organization name').fill('Later Org');
  await page.getByRole('button', { name: 'Create Organization' }).click();

  await expect(page).toHaveURL(/#\/search/);
  await expectOwns('Later Org');
});
