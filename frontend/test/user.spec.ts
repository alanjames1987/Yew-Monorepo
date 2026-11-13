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

  // The name field is populated from GET /v1/user/me on mount - wait for that
  // to settle before interacting (otherwise the late response re-renders the
  // form mid-interaction). Then overwrite and submit via Enter (avoids the
  // Save button's actionability flakiness while the form settles).
  await page.waitForLoadState('networkidle');
  await page.locator('#name').fill('My New Name');
  await page.locator('#name').press('Enter');

  // A successful PATCH surfaces a toast; the field keeps the new value.
  await expect(page.getByText('Profile updated successfully!')).toBeVisible();
  await expect(page.locator('#name')).toHaveValue('My New Name');
});
