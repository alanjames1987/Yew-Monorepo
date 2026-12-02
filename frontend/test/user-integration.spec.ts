import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase, getUserId } from './util/database';
import { seedAndLogin, seedUser, userMock } from './util/user.mock';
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
    `INSERT INTO "user_integration" (user_id, organization_id, integration_domain, name)
     VALUES ($1, (SELECT id FROM "organization" WHERE is_default), 'crawler', 'My Crawler')`,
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

test('shows only your integrations until you pick other people', async ({
  page,
}) => {
  await seedAndLogin(db, page);
  const myId = await getUserId(db, userMock.email);
  await seedUserIntegration(db, myId, { name: 'Mine Integration' });

  await seedUser(db, 'housemate@example.com');
  const theirId = await getUserId(db, 'housemate@example.com');
  await seedUserIntegration(db, theirId, { name: 'Their Integration' });

  await page.goto('/#/user-integration');

  // Defaults to yourself
  const picker = page.getByTestId('integration-people-select');
  await expect(picker).toHaveText('You');
  await expect(page.getByText('Mine Integration')).toBeVisible();
  await expect(page.getByText('Their Integration')).toHaveCount(0);

  // Add the other member
  await picker.click();
  await page.getByRole('option', { name: 'housemate@example.com' }).click();
  await page.keyboard.press('Escape');

  await expect(page.getByText('Their Integration')).toBeVisible();
  await expect(page.getByText('Mine Integration')).toBeVisible();
  await expect(page.getByText('Owned by housemate@example.com')).toBeVisible();

  // The choice survives a reload
  await page.reload();
  await expect(page.getByText('Their Integration')).toBeVisible();

  // Drop yourself: only theirs
  await page.getByTestId('integration-people-select').click();
  await page.getByRole('option', { name: /^You/ }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Mine Integration')).toHaveCount(0);
  await expect(page.getByText('Their Integration')).toBeVisible();
});

test('View Details stays available when an integration needs re-authentication', async ({
  page,
}) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  const id = await seedUserIntegration(db, userId, {
    domain: 'gmail',
    name: 'Expired Gmail',
  });
  await db.query(
    `UPDATE "user_integration" SET sync_status = 'reauth_required' WHERE id = $1`,
    [id],
  );

  await page.goto('/#/user-integration');

  await expect(page.getByText('Expired Gmail')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Re-authenticate' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'View Details' }).click();
  await expect(page).toHaveURL(new RegExp(`#/user-integration/${id}$`));
});
