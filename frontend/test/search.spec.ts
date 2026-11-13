import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase, getUserId } from './util/database';
import { seedAndLogin, userMock } from './util/user.mock';
import { seedUserIntegration } from './util/seed';
import { indexSearchContent, clearSearchContent } from './util/opensearch';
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
  // Search reads from OpenSearch, so clear both stores for atomicity.
  await clearDatabase(db);
  await clearSearchContent();
});

test('search page renders', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await seedAndLogin(db, page);
  await expectGuardedRouteRendered(page, 'search', pageErrors);
});

test('search returns and renders a matching result', async ({ page }) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  const userIntegrationId = await seedUserIntegration(db, userId, {
    name: 'Search Source',
  });
  // Index a document in OpenSearch (owned by the logged-in user) with a
  // distinctive term so the query matches only it. Functional, not quality:
  // we only assert the result renders.
  await indexSearchContent({
    userId,
    userIntegrationId,
    title: 'Zebraphone Quarterly',
    body: 'the zebraphone revenue report for Q3',
  });

  await page.goto('/#/search');
  const input = page.locator('input[aria-label="Search query"]').first();
  await input.fill('zebraphone');
  await input.press('Enter');

  await expect(page.getByText('Zebraphone Quarterly')).toBeVisible();
});
