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

test('creates a user through the UI', async ({ page }) => {
  await seedAndLogin(db, page);
  await page.goto('/#/users');

  // Open the create dialog and fill it. Password must be >= 8 chars and the
  // confirmation must match or the form rejects it client-side.
  await page.getByRole('button', { name: 'New User' }).click();
  await page.locator('#user-name').fill('Created Via UI');
  await page.locator('#user-email').fill('created-via-ui@example.com');
  await page.locator('#user-password').fill('Passw0rd!23');
  await page.locator('#user-confirm-password').fill('Passw0rd!23');
  await page.getByRole('button', { name: 'Create' }).click();

  // On success the dialog closes and the list refetches with the new user.
  await expect(page.getByText('created-via-ui@example.com')).toBeVisible();
});

test('updates your own user through the UI', async ({ page }) => {
  await seedAndLogin(db, page);
  await seedUser(db, 'someone-else@example.com');
  await page.goto('/#/users');

  // Only your own row has an Edit button - updating another user is
  // forbidden until an admin role exists (Trello eS1nINEN).
  await expect(page.getByText('someone-else@example.com')).toBeVisible();
  await expect(
    page
      .locator('li', { hasText: 'someone-else@example.com' })
      .getByRole('button', { name: 'Edit' }),
  ).toHaveCount(0);

  await page
    .locator('li', { hasText: 'playwright@example.com' })
    .getByRole('button', { name: 'Edit' })
    .click();

  await page.locator('#edit-name').fill('Edited Name');
  await page.getByRole('button', { name: 'Save' }).click();

  // The dialog closes and the row reflects the new name.
  await expect(page.getByRole('button', { name: 'Save' })).toBeHidden();
  await expect(page.getByText('Edited Name')).toBeVisible();
});
