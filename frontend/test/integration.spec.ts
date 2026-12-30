import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase, getUserId } from './util/database';
import { seedAndLogin, userMock } from './util/user.mock';
import { skipFirstRunTutorial } from './util/seed';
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

test('integration page renders', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await seedAndLogin(db, page);
  await expectGuardedRouteRendered(page, 'integration', pageErrors);
});

test('lists integrations by name and follows page= in the address', async ({
  page,
}) => {
  await seedAndLogin(db, page);
  await skipFirstRunTutorial(db, await getUserId(db, userMock.email));
  await page.goto('/#/integration');

  const names = page.locator('ul li h2');
  await expect(names).toHaveCount(10);
  const firstPage = await names.allTextContents();
  const sorted = [...firstPage].sort((a, b) => {
    return a.trim().localeCompare(b.trim(), 'en', { sensitivity: 'base' });
  });
  expect(firstPage).toEqual(sorted);

  // Editing the address, not clicking a page button
  await page.evaluate(() => {
    window.location.hash = '#/integration?page=2';
  });
  await expect(names.first()).not.toHaveText(firstPage[0]);
  const secondPage = await names.allTextContents();
  expect(secondPage.some((name) => firstPage.includes(name))).toBe(false);

  // Back goes to the first page again
  await page.goBack();
  await expect(names.first()).toHaveText(firstPage[0]);
});

test('searches integrations and keeps the search in the address', async ({
  page,
}) => {
  await seedAndLogin(db, page);
  await skipFirstRunTutorial(db, await getUserId(db, userMock.email));
  await page.goto('/#/integration');

  const names = page.locator('ul li h2');
  await expect(names).toHaveCount(10);
  await page.getByLabel('Search integrations').fill('hello');

  await expect(names).toHaveCount(1);
  await expect(names.first()).toHaveText('Hello World');
  await expect(page).toHaveURL(/#\/integration\?(.*&)?q=hello$/);

  // A reload shows the same search
  await page.reload();
  await expect(page.getByLabel('Search integrations')).toHaveValue('hello');
  await expect(names).toHaveCount(1);

  await page.getByLabel('Search integrations').fill('no such integration');
  await expect(
    page.getByText('No integrations match "no such integration"'),
  ).toBeVisible();
});
