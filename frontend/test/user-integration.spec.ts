import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase, getUserId } from './util/database';
import { seedAndLogin, userMock } from './util/user.mock';
import { seedUserIntegration } from './util/seed';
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

test('renames a user integration through the UI', async ({ page }) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  await seedUserIntegration(db, userId, { name: 'Before Rename' });

  await page.goto('/#/user-integration');

  // The seeded name renders as the item heading before renaming.
  await expect(page.getByText('Before Rename')).toBeVisible();

  // Open the inline rename editor, replace the name, and save.
  await page.getByRole('button', { name: 'Rename' }).click();
  const nameInput = page.getByRole('textbox');
  await nameInput.fill('After Rename');
  await page.getByRole('button', { name: 'Save name' }).click();

  // The PATCH response drives the heading back to the display label.
  await expect(page.getByText('After Rename')).toBeVisible();
  await expect(page.getByText('Before Rename')).toHaveCount(0);
});

test('deletes a user integration through the UI', async ({ page }) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  await seedUserIntegration(db, userId, { name: 'Delete Me Integration' });

  await page.goto('/#/user-integration');

  await expect(page.getByText('Delete Me Integration')).toBeVisible();

  // Trigger the delete confirmation dialog from the list item, then confirm
  // inside the AlertDialog (the confirm action shares the "Remove
  // Integration" label with the list button, so scope it to the dialog).
  await page.getByRole('button', { name: 'Remove Integration' }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Remove Integration' })
    .click();

  await expect(page.getByText('Delete Me Integration')).toHaveCount(0);
});

// u7d20ujX: View Details is a real link, so ctrl/cmd-click and middle-click
// open the integration in a new tab.
test('View Details is a link to the integration page', async ({ page }) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  const id = await seedUserIntegration(db, userId, { name: 'Linked Host' });

  await page.goto('/#/user-integration');
  const link = page.getByRole('link', { name: 'View Details' });
  await expect(link).toHaveAttribute('href', `/#/user-integration/${id}`);

  await link.click();
  await expect.poll(() => page.url()).toContain(`#/user-integration/${id}`);
});
