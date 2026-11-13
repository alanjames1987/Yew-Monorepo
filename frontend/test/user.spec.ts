import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase } from './util/database';
import { seedAndLogin } from './util/user.mock';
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

test('user page renders', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await seedAndLogin(db, page);
  await expectGuardedRouteRendered(page, 'user', pageErrors);
});

test('updates the profile through the UI', async ({ page }) => {
  await seedAndLogin(db, page);
  await page.goto('/#/user');

  // The name field is populated from GET /v1/user/me on mount; overwrite it
  // and save. A successful PATCH surfaces a toast.
  await page.locator('#name').fill('My New Name');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByText('Profile updated successfully!')).toBeVisible();
  await expect(page.locator('#name')).toHaveValue('My New Name');
});
