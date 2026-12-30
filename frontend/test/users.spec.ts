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

test('accounts are only made by signing up, not on the users page', async ({
  page,
}) => {
  await seedAndLogin(db, page);
  await page.goto('/#/users');

  // Inviting is the way to add someone
  await page.getByRole('button', { name: 'Invite Someone' }).click();
  await expect(
    page.getByRole('heading', { name: 'Invite Someone' }),
  ).toBeVisible();
  await expect(page.locator('#user-password')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Create User' })).toHaveCount(0);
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

// Invitations: an admin makes a link, the invitee opens it signed out,
// signs up (an account with its own organization), then accepts. Only
// accepting puts them in the organization. The link then stops working.
test('invites someone who signs up from the link, then accepts', async ({
  page,
  browser,
}) => {
  await seedAndLogin(db, page);
  await page.goto('/#/users');

  await page.getByRole('button', { name: 'Invite Someone' }).click();
  await page.locator('#invite-email').fill('invited@example.com');
  await expect(page.getByTestId('invite-organization')).toContainText(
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
    invitee.getByRole('heading', { name: 'Join Default' }),
  ).toBeVisible();
  // Says plainly what the organization will see before anyone says yes
  await expect(invitee.getByTestId('invite-visibility')).toContainText(
    'searches and answers you make in it',
  );
  await expect(invitee.locator('#invite-email')).toHaveValue(
    'invited@example.com',
  );
  await invitee.locator('#invite-name').fill('Invited Person');
  await invitee.locator('#invite-password').fill('Passw0rd!23');
  await invitee.locator('#invite-confirm-password').fill('Passw0rd!23');
  await expect(invitee.locator('#invite-organization')).toHaveValue('Personal');
  await invitee.getByRole('button', { name: 'Sign Up' }).click();

  // Signed up and signed in, with an organization of their own, but not in
  // Default until they accept
  await expect(
    invitee.getByRole('button', { name: 'Accept Invitation' }),
  ).toBeVisible();
  const before = await db.query(
    `SELECT o.name FROM organization_user ou
     JOIN organization o ON o.id = ou.organization_id
     JOIN "user" u ON u.id = ou.user_id
     WHERE u.email = $1 ORDER BY o.name`,
    ['invited@example.com'],
  );
  expect(before.rows).toEqual([{ name: 'Personal' }]);

  await invitee.getByRole('button', { name: 'Accept Invitation' }).click();
  const [{ id: defaultId }] = (
    await db.query('SELECT id FROM organization WHERE is_default')
  ).rows;
  await expect(invitee).toHaveURL(
    new RegExp(`#/search\\?.*organizationId=${defaultId}`),
  );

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
