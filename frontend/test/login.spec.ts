import { test, expect } from '@playwright/test';
import { Client } from 'pg';
import { seedUser as seedInstalledUser } from './util/user.mock';

// Trello ioOIGM1v - full-stack frontend tests. These run against the real
// backend (see the frontend-tests workflow) and manage data directly in
// Postgres, the same way the backend e2e tests use App.clearDatabase().
//
// Atomicity: beforeEach TRUNCATEs so every test starts from an empty DB,
// and each test sets up exactly the data it needs. With no users the backend
// reports firstRun, and login.svelte redirects /#/login -> /#/sign-up. The
// test backend runs without ALLOW_SIGNUP, so after that sign-up is closed.

// Login test's user. Email is pre-normalized (lowercase, no whitespace) to
// match UserEntity's email transformer, since a direct INSERT bypasses it.
// Password >= 8 chars (UserEntity @MinLength).
const LOGIN_EMAIL = 'playwright-login@example.com';
const LOGIN_PASSWORD = 'Passw0rd!23';

// A distinct user created through the sign-up UI - deliberately NOT the
// login user, so that test stays self-contained.
const SIGN_UP_EMAIL = 'playwright-sign-up@example.com';
const SIGN_UP_PASSWORD = 'S1gnUp!2345';

// Same connection env the backend reads (see the frontend-tests workflow).
function createDbClient(): Client {
  return new Client({
    host: process.env.POSTGRES_URL ?? 'localhost',
    port: Number(process.env.POSTGRES_PORT ?? 5432),
    user: process.env.POSTGRES_USERNAME ?? 'postgres',
    password: process.env.POSTGRES_PASSWORD ?? 'postgres',
    database: process.env.POSTGRES_DB ?? 'canknowpy_test',
  });
}

let db: Client;

// A user the way a finished install has one: in the default organization,
// which they own.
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

test('login page sends a new install to sign up', async ({ page }) => {
  await page.goto('/#/login');

  // No users -> firstRun, so login.svelte sends us to sign up
  await expect(page).toHaveURL(/#\/sign-up/);
  await expect(page.getByTestId('sign-up-intro')).toContainText(
    'first account on this server',
  );
  await expect(page.getByRole('button', { name: 'Sign Up' })).toBeVisible();
});

test('the old first-run address goes to sign up', async ({ page }) => {
  await page.goto('/#/bootstrap');
  await expect(page).toHaveURL(/#\/sign-up/);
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

async function expectOwns(organization: string) {
  // The account owns the organization it named, which is what lets it do
  // everything (Trello pdbQfza6)
  const owned = await db.query(
    `SELECT o.name AS organization, o.is_default FROM "organization" o
     JOIN "user" u ON u.id = o.owner_user_id
     WHERE u.email = $1`,
    [SIGN_UP_EMAIL],
  );
  expect(owned.rows).toEqual([{ organization, is_default: true }]);
}

test('signing up makes the first account and its organization in one step', async ({
  page,
}) => {
  await page.goto('/#/sign-up');

  await page.locator('#sign-up-name').fill('Playwright Sign Up');
  await page.locator('#sign-up-email').fill(SIGN_UP_EMAIL);
  await page.locator('#sign-up-password').fill(SIGN_UP_PASSWORD);
  await page.locator('#sign-up-confirm-password').fill(SIGN_UP_PASSWORD);
  await page.locator('#sign-up-organization').fill('Playwright Org');
  await page.getByRole('button', { name: 'Sign Up' }).click();

  // Straight into the app, logged in, inside the new organization
  await expect(page).toHaveURL(/#\/search\?.*organizationId=/);
  await expect(
    page.locator('a[data-sidebar="menu-button"][href="/#/search"]'),
  ).toBeVisible();
  await expectOwns('Playwright Org');
});

test('once an account exists, sign-up is closed without ALLOW_SIGNUP', async ({
  page,
}) => {
  await seedUser(LOGIN_EMAIL, LOGIN_PASSWORD);

  await page.goto('/#/login');
  await expect(page.getByRole('link', { name: 'Sign up' })).toHaveCount(0);

  await page.goto('/#/sign-up');
  await expect(page).toHaveURL(/#\/login/);

  const res = await page.request.post(
    `${process.env.BACKEND_URL ?? 'http://localhost:3000'}/v1/user/sign-up`,
    {
      data: {
        name: 'Stranger',
        email: 'stranger@example.com',
        password: SIGN_UP_PASSWORD,
        organizationName: 'Stranger Org',
      },
    },
  );
  expect(res.status()).toBe(403);
  expect((await res.json()).code).toBe('SIGN_UP_CLOSED');
});
