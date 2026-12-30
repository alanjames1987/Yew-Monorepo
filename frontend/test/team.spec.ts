import { test, expect, type Page } from '@playwright/test';
import type { Client } from 'pg';

import {
  BACKEND_URL,
  createDbClient,
  clearDatabase,
  getUserId,
} from './util/database';
import { seedAndLogin, userMock } from './util/user.mock';
import { skipFirstRunTutorial } from './util/seed';

let db: Client;

test.beforeAll(async () => {
  db = createDbClient();
  await db.connect();
});

test.afterAll(async () => {
  await db.end();
});

test.beforeEach(async ({ page }) => {
  await clearDatabase(db);
  await seedAndLogin(db, page);
  await skipFirstRunTutorial(db, await getUserId(db, userMock.email));
});

async function seedOrganization(page: Page, name: string): Promise<any> {
  const res = await page.request.post(`${BACKEND_URL}/v1/organization`, {
    data: { name },
  });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()).result;
}

test('the sidebar links to Teams', async ({ page }) => {
  await page.goto('/#/search');
  await page.getByRole('link', { name: 'Teams', exact: true }).click();
  await expect(page).toHaveURL(/#\/team(\?|$)/);
  await expect(
    page.getByRole('heading', { name: 'Teams', level: 1 }),
  ).toBeVisible();
});

test("manages the teams of the organization you're in", async ({ page }) => {
  const acme = await seedOrganization(page, 'Acme');

  await page.goto('/#/team');

  // Starts in the default organization (Trello ejNdM3Ei); the sidebar
  // switches to another
  const switcher = page.getByTestId('organization-switcher');
  await expect(switcher).toHaveText('Default');
  await expect(page.getByRole('link', { name: /Main/ })).toBeVisible();
  await switcher.click();
  await page.getByRole('option', { name: 'Acme' }).click();
  await expect(page).toHaveURL(new RegExp(`organizationId=${acme.id}`));
  await expect(switcher).toHaveText('Acme');

  // Create a team there
  await page.getByRole('button', { name: 'New Team' }).click();
  await page.locator('#named-list-name').fill('Finance');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('link', { name: /Finance/ })).toBeVisible();

  // A reload keeps the organization
  await page.reload();
  await expect(switcher).toHaveText('Acme');
  await expect(page.getByRole('link', { name: /Finance/ })).toBeVisible();

  // The team belongs to Acme, not Default
  await switcher.click();
  await page.getByRole('option', { name: 'Default' }).click();
  await expect(switcher).toHaveText('Default');
  await expect(page.getByRole('link', { name: /Main/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Finance/ })).toHaveCount(0);
});

// Back and forward over a switch reload into that organization
test('back and forward follow the organization', async ({ page }) => {
  const acme = await seedOrganization(page, 'Acme');
  await page.request.post(`${BACKEND_URL}/v1/team?organizationId=${acme.id}`, {
    data: { name: 'Only In Acme' },
  });
  const switcher = page.getByTestId('organization-switcher');

  await page.goto('/#/team');
  await expect(switcher).toHaveText('Default');
  await switcher.click();
  await page.getByRole('option', { name: 'Acme' }).click();
  await expect(page.getByRole('link', { name: /Only In Acme/ })).toBeVisible();

  await page.goBack();
  await expect(switcher).toHaveText('Default');
  await expect(page.getByRole('link', { name: /Only In Acme/ })).toHaveCount(0);
  await page.goForward();
  await expect(switcher).toHaveText('Acme');
  await expect(page.getByRole('link', { name: /Only In Acme/ })).toBeVisible();
});
