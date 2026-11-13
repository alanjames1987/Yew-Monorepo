import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase } from './util/database';
import { seedAndLogin, seedUser } from './util/user.mock';
import { expectGuardedRouteRendered } from './util/render';

let db: Client;

test.beforeAll(async () => {
  db = createDbClient();
  await db.connect();
});

test.afterAll(async () => {
  await db.end();
});

test.beforeEach(async () => {
  await clearDatabase(db);
});

test('users page renders', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await seedAndLogin(db, page);
  await expectGuardedRouteRendered(page, 'users', pageErrors);
});

test('users page lists a seeded user', async ({ page }) => {
  await seedAndLogin(db, page);
  await seedUser(db, 'users-seed@example.com');

  await page.goto('/#/users');

  await expect(page.getByText('users-seed@example.com')).toBeVisible();
});
