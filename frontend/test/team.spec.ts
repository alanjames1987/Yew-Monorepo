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
  await expect(page).toHaveURL(/#\/team$/);
  await expect(
    page.getByRole('heading', { name: 'Teams', level: 1 }),
  ).toBeVisible();
});

test('picks an organization and manages its teams', async ({ page }) => {
  const acme = await seedOrganization(page, 'Acme');

  await page.goto('/#/team');

  // Starts on the default organization
  const picker = page.getByTestId('team-organization-select');
  await expect(picker).toHaveText('Default');
  await expect(page.getByText('Teams in Default')).toBeVisible();

  // Switch to Acme
  await picker.click();
  await page.getByRole('option', { name: 'Acme' }).click();
  await expect(page.getByText('Teams in Acme')).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`organizationId=${acme.id}`));

  // Create a team there
  await page.getByRole('button', { name: 'New Team' }).click();
  await page.locator('#named-list-name').fill('Finance');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('link', { name: /Finance/ })).toBeVisible();

  // A reload keeps the organization
  await page.reload();
  await expect(page.getByTestId('team-organization-select')).toHaveText('Acme');
  await expect(page.getByRole('link', { name: /Finance/ })).toBeVisible();

  // The team belongs to Acme, not Default
  await page.getByTestId('team-organization-select').click();
  await page.getByRole('option', { name: 'Default' }).click();
  await expect(page.getByText('Teams in Default')).toBeVisible();
  await expect(page.getByRole('link', { name: /Finance/ })).toHaveCount(0);
});

// JdxZUjj2: back and forward follow the organization picked, and an old
// ?organization= link still opens it
test('back and forward follow the organization', async ({ page }) => {
  const acme = await seedOrganization(page, 'Acme');
  const picker = page.getByTestId('team-organization-select');

  await page.goto('/#/team');
  await expect(page.getByText('Teams in Default')).toBeVisible();
  await picker.click();
  await page.getByRole('option', { name: 'Acme' }).click();
  await expect(page.getByText('Teams in Acme')).toBeVisible();

  await page.goBack();
  await expect(page.getByText('Teams in Default')).toBeVisible();
  await expect(picker).toHaveText('Default');
  await page.goForward();
  await expect(page.getByText('Teams in Acme')).toBeVisible();

  await page.goto(`/#/team?organization=${acme.id}`);
  await page.reload();
  await expect(page.getByText('Teams in Acme')).toBeVisible();
});
