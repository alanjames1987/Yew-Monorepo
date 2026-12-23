import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase, getUserId } from './util/database';
import { seedAndLogin, seedUser, userMock } from './util/user.mock';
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
  // Like an invitation, it names an organization and team: the default
  // organization and its Main team to start with
  await expect(page.getByTestId('user-organization-select')).toContainText(
    'Default',
  );
  await expect(page.getByTestId('user-team-select')).toContainText('Main');
  await page.getByRole('button', { name: 'Create', exact: true }).click();

  // On success the dialog closes and the list refetches with the new user.
  await expect(page.getByText('created-via-ui@example.com')).toBeVisible();

  // In the default organization and on its Main team
  const memberships = await db.query(
    `SELECT o.name AS organization, t.name AS team
     FROM "user" u
     JOIN team_user tu ON tu.user_id = u.id
     JOIN team t ON t.id = tu.team_id
     JOIN organization o ON o.id = t.organization_id
     WHERE u.email = $1`,
    ['created-via-ui@example.com'],
  );
  expect(memberships.rows).toEqual([{ organization: 'Default', team: 'Main' }]);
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

// Invitations: an admin makes a link, the invitee opens it
// signed out, chooses a password and lands signed in. The link then stops
// working.
test('invites someone who signs up from the link', async ({
  page,
  browser,
}) => {
  await seedAndLogin(db, page);
  await page.goto('/#/users');

  await page.getByRole('button', { name: 'New User' }).click();
  await page.getByRole('tab', { name: 'Create Invitation' }).click();
  await page.locator('#invite-email').fill('invited@example.com');
  await expect(page.getByTestId('invite-organization-select')).toContainText(
    'Default',
  );
  await expect(page.getByTestId('invite-team-select')).toContainText('Main');
  await page.getByRole('button', { name: 'Create Invitation' }).click();

  const link = await page.getByTestId('invitation-link').inputValue();
  expect(link).toMatch(/\/#\/invite\/[0-9a-f-]{36}$/);
  await page.getByRole('button', { name: 'Done' }).click();

  // Waiting on the Pending Invitations tab
  await page.getByRole('tab', { name: 'Pending Invitations' }).click();
  await expect(page.getByText('invited@example.com')).toBeVisible();

  // The invitee, in a browser with nobody signed in
  const context = await browser.newContext();
  const invitee = await context.newPage();
  await invitee.goto(link);
  await expect(
    invitee.getByRole('heading', { name: 'Join Yew Search' }),
  ).toBeVisible();
  await expect(invitee.locator('#invite-email')).toHaveValue(
    'invited@example.com',
  );
  await invitee.locator('#invite-name').fill('Invited Person');
  await invitee.locator('#invite-password').fill('Passw0rd!23');
  await invitee.locator('#invite-confirm-password').fill('Passw0rd!23');
  await invitee.getByRole('button', { name: 'Sign Up' }).click();
  await expect(invitee).toHaveURL(/#\/search/);

  // Used up
  await invitee.goto(link);
  await expect(
    invitee.getByRole('heading', { name: 'Invitation Not Found' }),
  ).toBeVisible();
  await context.close();

  // No longer pending, and now a user
  await page.reload();
  await expect(page.getByText('No pending invitations')).toBeVisible();
  await page.getByRole('tab', { name: 'Users' }).click();
  await expect(page.getByText('invited@example.com')).toBeVisible();
});

test('an unknown invitation link says so', async ({ page }) => {
  await page.goto('/#/invite/7f3c9a52-4b1e-4d2a-9c8e-1a2b3c4d5e6f');
  await expect(
    page.getByRole('heading', { name: 'Invitation Not Found' }),
  ).toBeVisible();
});

// JdxZUjj2: back and forward follow the tab, which the page writes to the
// address with pushState
test('back and forward follow the tab', async ({ page }) => {
  await seedAndLogin(db, page);
  await skipFirstRunTutorial(db, await getUserId(db, userMock.email));
  const usersTab = page.getByRole('tab', { name: 'Users' });
  const invitationsTab = page.getByRole('tab', { name: 'Pending Invitations' });

  await page.goto('/#/users');
  await invitationsTab.click();
  await expect(invitationsTab).toHaveAttribute('aria-selected', 'true');
  await page.goBack();
  await expect(usersTab).toHaveAttribute('aria-selected', 'true');
  await page.goForward();
  await expect(invitationsTab).toHaveAttribute('aria-selected', 'true');
});
