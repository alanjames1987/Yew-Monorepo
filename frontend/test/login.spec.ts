import { test, expect } from '@playwright/test';
import { Client } from 'pg';
import * as argon2 from 'argon2';

// Trello ioOIGM1v. Two tiers in this file:
//  - the render test is hermetic (auth-free /#/login, no backend/DB)
//  - the login-flow test is full-stack: it seeds a real user straight into
//    Postgres and drives the real login. It needs the backend running
//    (the app POSTs to its BACKEND_URL) and Postgres reachable with the
//    same env vars the backend uses.

test('login page renders its form', async ({ page }) => {
  await page.goto('/#/login');

  await expect(page.getByRole('heading', { name: 'Log In' })).toBeVisible();
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await expect(page.locator('input[type="password"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log In' })).toBeVisible();
});

// Fixed, non-secret test credentials. Email is already normalized
// (lowercase, no whitespace) to match UserEntity's email transformer, since
// a direct INSERT bypasses it. Password >= 8 chars (UserEntity @MinLength).
const TEST_EMAIL = 'playwright-login@example.com';
const TEST_PASSWORD = 'Passw0rd!23';

// Same connection env the backend reads (see src/config / the e2e workflow).
function createDbClient(): Client {
  return new Client({
    host: process.env.POSTGRES_URL ?? 'localhost',
    port: Number(process.env.POSTGRES_PORT ?? 5432),
    user: process.env.POSTGRES_USERNAME ?? 'postgres',
    password: process.env.POSTGRES_PASSWORD ?? 'postgres',
    database: process.env.POSTGRES_DB ?? 'yew_test',
  });
}

test.describe('login flow', () => {
  let db: Client;

  test.beforeAll(async () => {
    db = createDbClient();
    await db.connect();
  });

  test.afterAll(async () => {
    await db.end();
  });

  test.beforeEach(async () => {
    // Atomic per test: wipe everything first (cascades from "user"), same
    // spirit as the backend's App.clearDatabase() in afterEach.
    await db.query('TRUNCATE TABLE "user" RESTART IDENTITY CASCADE');

    // Create the user exactly like the backend's UserEntity hashPassword
    // hook: argon2.hash() of the plaintext. id / name / timestamps take
    // their column defaults.
    const hashedPassword = await argon2.hash(TEST_PASSWORD);
    await db.query('INSERT INTO "user" (email, password) VALUES ($1, $2)', [
      TEST_EMAIL,
      hashedPassword,
    ]);
  });

  test('a seeded user can log in', async ({ page }) => {
    await page.goto('/#/login');

    await page.getByPlaceholder('Email').fill(TEST_EMAIL);
    await page.getByPlaceholder('Password').fill(TEST_PASSWORD);
    await page.getByRole('button', { name: 'Log In' }).click();

    // Logged in: routed off the login page and the authenticated sidebar
    // (its Search link) renders.
    await expect(page).not.toHaveURL(/#\/login/);
    await expect(page.locator('a[href="/#/search"]')).toBeVisible();
  });
});
