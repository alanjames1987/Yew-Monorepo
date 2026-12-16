import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase } from './util/database';
import { seedAndLogin } from './util/user.mock';

// `/` is a redirect page (home.svelte sends the browser to /#/search).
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

test('home redirects to search', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await seedAndLogin(db, page);
  await page.goto('/#/');

  await expect(page).toHaveURL(/#\/search/);
  await expect(
    page.locator('a[data-sidebar="menu-button"][href="/#/search"]'),
  ).toBeVisible();
  expect(pageErrors, 'page errors on /#/').toEqual([]);
});
