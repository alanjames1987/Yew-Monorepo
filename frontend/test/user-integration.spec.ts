import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase, getUserId } from './util/database';
import { seedAndLogin, seedUser, userMock } from './util/user.mock';
import {
  seedUserIntegration,
  shareWithMain,
  skipFirstRunTutorial,
  FIRST_ORGANIZATION,
} from './util/seed';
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
    `INSERT INTO "user_integration"
       (user_id, organization_id, integration_domain, name)
     VALUES ($1, ${FIRST_ORGANIZATION}, 'crawler', 'My Crawler')`,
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
  // They share it with a team I'm on (Trello 8rgMr2wW)
  await shareWithMain(
    db,
    await seedUserIntegration(db, theirId, { name: 'Their Integration' }),
  );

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
  await page.getByRole('link', { name: 'View Details' }).click();
  await expect(page).toHaveURL(
    new RegExp(`#/user-integration/${id}(\\?organizationId=[^&]+)?$`),
  );
});

test('only the owner can re-authenticate an integration', async ({ page }) => {
  await seedAndLogin(db, page);
  const myId = await getUserId(db, userMock.email);
  const mine = await seedUserIntegration(db, myId, {
    domain: 'gmail',
    name: 'My Expired Gmail',
  });

  await seedUser(db, 'housemate@example.com');
  const theirId = await getUserId(db, 'housemate@example.com');
  const theirs = await seedUserIntegration(db, theirId, {
    domain: 'gmail',
    name: 'Their Expired Gmail',
  });
  await shareWithMain(db, theirs);
  await db.query(
    `UPDATE "user_integration" SET sync_status = 'reauth_required' WHERE id = ANY($1)`,
    [[mine, theirs]],
  );

  const tooltip =
    'Re-authentication can only be done by the user who set up the integration.';

  // List page, showing both people
  await page.goto(`/#/user-integration?inUserIds=${myId},${theirId}`);
  await expect(page.getByText('Their Expired Gmail')).toBeVisible();

  const ownerOnly = page.getByTestId('reauth-owner-only');
  await expect(ownerOnly).toHaveCount(1);
  await expect(ownerOnly).toHaveAttribute('aria-disabled', 'true');
  // Mine stays a normal, enabled button
  await expect(
    page
      .getByRole('button', { name: 'Re-authenticate' })
      .and(page.locator(':not([aria-disabled])')),
  ).toBeEnabled();

  await ownerOnly.hover();
  await expect(page.getByText(tooltip).first()).toBeVisible();

  // Clicking does nothing
  await ownerOnly.click({ force: true });
  await expect(page).toHaveURL(/#\/user-integration\?/);

  // Details page for theirs
  await page.goto(`/#/user-integration/${theirs}`);
  const detailButton = page.getByTestId('reauth-owner-only');
  await expect(detailButton).toHaveAttribute('aria-disabled', 'true');
  await detailButton.hover();
  await expect(page.getByText(tooltip).first()).toBeVisible();

  // Details page for mine: a normal button. A hash-only change doesn't
  // remount the page, so load it fresh.
  await page.goto(`/#/user-integration/${mine}`);
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Re-authenticate Integration' }),
  ).toBeEnabled();
  await expect(page.getByTestId('reauth-owner-only')).toHaveCount(0);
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

test('lists by name, follows page= in the address, and searches', async ({
  page,
}) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  await skipFirstRunTutorial(db, userId);
  // Seeded out of order, so the list has to sort them
  for (const number of [12, 3, 7, 1, 10, 5, 2, 11, 9, 4, 8, 6]) {
    await seedUserIntegration(db, userId, {
      name: `Integration ${String(number).padStart(2, '0')}`,
    });
  }

  await page.goto('/#/user-integration');
  const names = page.locator('ul li h2');
  await expect(names).toHaveCount(10);
  await expect(names.first()).toHaveText('Integration 01');
  await expect(names.last()).toHaveText('Integration 10');

  // Editing the address, not clicking a page button
  await page.evaluate(() => {
    window.location.hash = '#/user-integration?page=2';
  });
  await expect(names).toHaveText(['Integration 11', 'Integration 12']);

  await page.goBack();
  await expect(names.first()).toHaveText('Integration 01');

  // Search goes back to the first page and is kept in the address
  await page.getByLabel('Search integrations').fill('07');
  await expect(names).toHaveText(['Integration 07']);
  await expect(page).toHaveURL(/#\/user-integration\?(.*&)?q=07$/);

  await page.reload();
  await expect(names).toHaveText(['Integration 07']);
});

test('a token-based integration asks for new credentials, not OAuth', async ({
  page,
}) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  await skipFirstRunTutorial(db, userId);
  const id = await seedUserIntegration(db, userId, {
    domain: 'gitea-issues',
    name: 'Rejected Gitea',
  });
  await db.query(
    `UPDATE "user_integration" SET sync_status = 'reauth_required' WHERE id = $1`,
    [id],
  );

  await page.goto('/#/user-integration');
  await expect(page.getByText('Credentials Need Updating')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Re-authenticate' }),
  ).toHaveCount(0);

  // Goes to the integration's page, where Edit Settings changes the token
  const update = page.getByRole('link', { name: 'Update Credentials' });
  await expect(update).toHaveAttribute('href', `/#/user-integration/${id}`);
  await update.click();

  await expect(page.getByText('Credentials Need Updating')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Re-authenticate Integration' }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Update Credentials' }).click();
  await expect(
    page.getByRole('dialog').getByText('Edit Settings'),
  ).toBeVisible();
});
