import { Client } from 'pg';
import * as argon2 from 'argon2';
import { expect, type Page } from '@playwright/test';

// Shared full-stack test harness (Trello ioOIGM1v). Tests talk to the real
// backend and manage data directly in Postgres, the same way the backend
// e2e tests do. clearDatabase() is the frontend equivalent of the backend's
// App.clearDatabase() - call it in beforeEach so every test is atomic.

export const BACKEND_URL = process.env.BACKEND_URL ?? 'http://localhost:3000';

// Fixed, non-secret test credentials. Email is pre-normalized (lowercase,
// no whitespace) to match UserEntity's email transformer, since a direct
// INSERT bypasses it. Password >= 8 chars (UserEntity @MinLength).
export const TEST_EMAIL = 'playwright@example.com';
export const TEST_PASSWORD = 'Passw0rd!23';

export function createDbClient(): Client {
  return new Client({
    host: process.env.POSTGRES_URL ?? 'localhost',
    port: Number(process.env.POSTGRES_PORT ?? 5432),
    user: process.env.POSTGRES_USERNAME ?? 'postgres',
    password: process.env.POSTGRES_PASSWORD ?? 'postgres',
    database: process.env.POSTGRES_DB ?? 'yew_test',
  });
}

// Truncate every table (cascading FKs, resetting identities) except the
// migration ledger - the frontend equivalent of the backend's
// App.clearDatabase(). Discovers tables dynamically so new entities are
// covered automatically.
export async function clearDatabase(db: Client): Promise<void> {
  const { rows } = await db.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables
     WHERE schemaname = 'public' AND tablename <> 'migrations'`,
  );
  if (rows.length === 0) {
    return;
  }
  const tables = rows.map((r) => `"${r.tablename}"`).join(', ');
  await db.query(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
}

// Insert a user exactly like the backend's UserEntity hashPassword hook
// (argon2.hash of the plaintext). id / name / timestamps take column
// defaults.
export async function seedUser(
  db: Client,
  email: string = TEST_EMAIL,
  password: string = TEST_PASSWORD,
): Promise<void> {
  const hashedPassword = await argon2.hash(password);
  await db.query('INSERT INTO "user" (email, password) VALUES ($1, $2)', [
    email,
    hashedPassword,
  ]);
}

// Log in over the API. page.request shares the browser context's cookie
// jar, so the session cookie it sets is sent on subsequent page.goto()s -
// i.e. the page is authenticated without driving the login form.
export async function login(
  page: Page,
  email: string = TEST_EMAIL,
  password: string = TEST_PASSWORD,
): Promise<void> {
  const res = await page.request.post(`${BACKEND_URL}/v1/user-session`, {
    data: { email, password },
  });
  if (!res.ok()) {
    throw new Error(`login failed: ${res.status()} ${await res.text()}`);
  }
}

// Seed a user and authenticate the page in one step.
export async function seedAndLogin(db: Client, page: Page): Promise<void> {
  await seedUser(db);
  await login(page);
}

// Assert a guarded route renders: it stays on the route (not bounced to
// /login, which would mean the auth guard failed or the page crashed), the
// authenticated sidebar shell mounted, and nothing threw. `pageErrors` must
// be collected from a page.on('pageerror', ...) set up before navigation.
export async function expectGuardedRouteRendered(
  page: Page,
  hashRoute: string,
  pageErrors: string[],
): Promise<void> {
  await page.goto(`/#/${hashRoute}`);
  await expect(page).toHaveURL(new RegExp(`#/${hashRoute}(\\?|$)`));
  // Sidebar's Search link only renders inside the authenticated app shell.
  await expect(page.locator('a[href="/#/search"]')).toBeVisible();
  expect(pageErrors, `page errors on /#/${hashRoute}`).toEqual([]);
}
