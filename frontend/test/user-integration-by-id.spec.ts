import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase } from './util/database';
import { seedAndLogin } from './util/user.mock';

// The dynamic /user-integration/:id route. With no matching integration it
// renders its "Integration Not Found" state - which is enough to prove the
// page mounts and handles a missing id (a fresh DB has no integrations).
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

test('user-integration detail page renders (not-found state)', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await seedAndLogin(db, page);
  await page.goto('/#/user-integration/00000000-0000-4000-8000-000000000000');

  await expect(
    page.getByRole('heading', { name: 'Integration Not Found' }),
  ).toBeVisible();
  expect(pageErrors, 'page errors on user-integration/:id').toEqual([]);
});
