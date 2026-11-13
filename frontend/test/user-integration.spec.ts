import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase } from './util/database';
import { seedAndLogin, userMock } from './util/user.mock';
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

test('user-integration page renders', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await seedAndLogin(db, page);
  await expectGuardedRouteRendered(page, 'user-integration', pageErrors);
});

test('user-integration page lists a seeded integration', async ({ page }) => {
  await seedAndLogin(db, page);

  // Seed a user_integration owned by the logged-in user. All other columns
  // (credentials/config/status/sync_status/poll_interval) take their
  // defaults, so only user_id/domain/name are needed.
  const { rows } = await db.query<{ id: string }>(
    'SELECT id FROM "user" WHERE email = $1',
    [userMock.email],
  );
  await db.query(
    `INSERT INTO "user_integration" (user_id, integration_domain, name)
     VALUES ($1, 'crawler', 'My Crawler')`,
    [rows[0].id],
  );

  await page.goto('/#/user-integration');

  await expect(page.getByText('My Crawler')).toBeVisible();
});
