import { test, expect, type Page } from '@playwright/test';
import type { Client } from 'pg';

import {
  BACKEND_URL,
  createDbClient,
  clearDatabase,
  getUserId,
} from './util/database';
import { login, seedAndLogin, seedUser, userMock } from './util/user.mock';
import {
  createConfigViaApi,
  defaultOrganizationId,
  seedUserIntegration,
  skipFirstRunTutorial,
} from './util/seed';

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

// An organizationId in the data goes in the address instead: every request
// runs in the one it names, never one from the body (Trello ejNdM3Ei)
async function post(page: Page, path: string, data: object): Promise<any> {
  const { organizationId, ...fields } = data as Record<string, unknown>;
  const url = organizationId
    ? `${BACKEND_URL}/v1/${path}?organizationId=${organizationId}`
    : `${BACKEND_URL}/v1/${path}`;
  const res = await page.request.post(url, { data: fields });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()).result;
}

const seedOrganization = (page: Page, name = 'Acme') =>
  post(page, 'organization', { name });

// Into the default organization and its Main team. Nobody can be added to
// an organization without accepting, so the account is seeded directly.
async function seedPerson(
  name = 'Jane Doe',
  email = 'jane@example.com',
): Promise<{ id: string }> {
  return { id: await seedUser(db, email, 'Passw0rd!23', name) };
}

test('creates and renames an organization, which has no Delete', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await page.goto('/#/organization');
  // The signed-in account is already in the default organization
  await expect(page.getByRole('link', { name: /Default/ })).toBeVisible();

  await page.getByRole('button', { name: 'New Organization' }).click();
  await page.locator('#named-list-name').fill('Acme');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('link', { name: /Acme/ })).toBeVisible();

  await page.getByRole('button', { name: 'Edit Acme' }).click();
  await page.locator('#named-list-name').fill('Globex');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: /Globex/ })).toBeVisible();

  await expect(page.getByRole('button', { name: 'Delete Globex' })).toHaveCount(
    0,
  );

  expect(pageErrors).toEqual([]);
});

test("the default organization and its Main team can't be deleted", async ({
  page,
}) => {
  await seedPerson();
  await page.goto('/#/organization');

  await expect(
    page.getByRole('button', { name: 'Edit Default' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Delete Default' }),
  ).toHaveCount(0);

  await page.getByRole('link', { name: /Default/ }).click();
  await expect(page.getByRole('button', { name: 'Edit Main' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete Main' })).toHaveCount(
    0,
  );
});

test('creates and deletes a team', async ({ page }) => {
  const { id } = await seedOrganization(page);
  await page.goto(`/#/organization/${id}`);
  await expect(page.getByRole('link', { name: /Main/ })).toBeVisible();

  await page.getByRole('button', { name: 'New Team' }).click();
  await page.locator('#named-list-name').fill('Finance');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('link', { name: /Finance/ })).toBeVisible();

  await page.getByRole('button', { name: 'Delete Finance' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('link', { name: /Finance/ })).toHaveCount(0);
});

test('invites someone to an organization, puts them on a team once they accept, then removes them', async ({
  page,
  browser,
}) => {
  const { id } = await seedOrganization(page);
  const team = await post(page, 'team', {
    organizationId: id,
    name: 'Finance',
  });
  await seedPerson();

  // not in the organization yet, so can't be put on its team
  await page.goto(`/#/team/${team.id}?organizationId=${id}`);
  await page.getByRole('button', { name: 'Add Member' }).click();
  await page.locator('#member-user').click();
  await expect(page.getByRole('option')).toHaveCount(1);
  await expect(page.getByRole('option', { name: /Jane/ })).toHaveCount(0);

  // An organization invites: nobody joins without saying yes
  await page.goto(`/#/organization/${id}`);
  await page.getByRole('tab', { name: 'Members' }).click();
  await page.getByRole('button', { name: 'Invite Someone' }).click();
  await page.locator('#invite-email').fill('jane@example.com');
  await page.getByRole('button', { name: 'Create Invitation' }).click();
  const link = await page.getByTestId('invitation-link').inputValue();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('jane@example.com')).toHaveCount(0);

  // Jane already has an account: she logs in and accepts
  const context = await browser.newContext();
  const jane = await context.newPage();
  await login(jane, 'jane@example.com', 'Passw0rd!23');
  await jane.goto(link);
  await jane.getByRole('button', { name: 'Accept Invitation' }).click();
  await expect(jane).toHaveURL(new RegExp(`organizationId=${id}`));
  await context.close();

  await page.reload();
  await expect(page.getByText('jane@example.com')).toBeVisible();

  await page.goto(`/#/team/${team.id}?organizationId=${id}`);
  await page.getByRole('button', { name: 'Add Member' }).click();
  await page.locator('#member-user').click();
  await page.getByRole('option', { name: /Jane Doe/ }).click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('jane@example.com')).toBeVisible();

  await page.getByRole('button', { name: 'Back to Acme' }).click();
  await page.getByRole('tab', { name: 'Members' }).click();
  await page.getByRole('button', { name: 'Remove Jane Doe' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.getByText('jane@example.com')).toHaveCount(0);

  // gone from the organization's teams too
  await page.goto(`/#/team/${team.id}?organizationId=${id}`);
  await expect(page.getByText('No members yet')).toBeVisible();
});

test('a reload keeps the tab, the page and the open modal', async ({
  page,
}) => {
  const { id } = await seedOrganization(page);
  for (let n = 1; n <= 11; n++) {
    await post(page, 'team', {
      organizationId: id,
      name: `Team ${String(n).padStart(2, '0')}`,
    });
  }

  await page.goto(`/#/organization/${id}`);
  await page.getByRole('button', { name: 'Page 2' }).click();
  await expect(page.getByRole('link', { name: /Team 11/ })).toBeVisible();
  await page.getByRole('button', { name: 'Edit Team 11' }).click();
  await page.reload();
  await expect(page.locator('#named-list-name')).toHaveValue('Team 11');

  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('tab', { name: 'Members' }).click();
  await page.getByRole('button', { name: 'Invite Someone' }).click();
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Invite Someone' }),
  ).toBeVisible();
});

// JdxZUjj2: back and forward undo and redo the page, the modal and the tab,
// which the page writes to the address with pushState
test('back and forward follow the page, the modal and the tab', async ({
  page,
}) => {
  const { id } = await seedOrganization(page);
  for (let n = 1; n <= 11; n++) {
    await post(page, 'team', {
      organizationId: id,
      name: `Team ${String(n).padStart(2, '0')}`,
    });
  }
  const team01 = page.getByRole('link', { name: /Team 01/ });
  const team11 = page.getByRole('link', { name: /Team 11/ });
  const nameField = page.locator('#named-list-name');
  const membersTab = page.getByRole('tab', { name: 'Members' });
  const addMember = page.getByRole('heading', { name: 'Invite Someone' });

  await page.goto(`/#/organization/${id}`);
  await expect(team01).toBeVisible();
  await page.getByRole('button', { name: 'Page 2' }).click();
  await expect(team11).toBeVisible();
  await page.getByRole('button', { name: 'Edit Team 11' }).click();
  await expect(nameField).toHaveValue('Team 11');

  await page.goBack();
  await expect(nameField).toBeHidden();
  await expect(team11).toBeVisible();
  await page.goBack();
  await expect(team01).toBeVisible();
  await page.goForward();
  await expect(team11).toBeVisible();
  await page.goForward();
  await expect(nameField).toHaveValue('Team 11');

  await page.getByRole('button', { name: 'Cancel' }).click();
  await membersTab.click();
  await page.getByRole('button', { name: 'Invite Someone' }).click();
  await expect(addMember).toBeVisible();
  await page.goBack();
  await expect(addMember).toBeHidden();
  await expect(membersTab).toHaveAttribute('aria-selected', 'true');
  // Back on Teams, still on the page it was left on
  await page.goBack();
  await expect(membersTab).toHaveAttribute('aria-selected', 'false');
  await expect(team11).toBeVisible();
});

test('back and forward follow the tab on a team', async ({ page }) => {
  const organizationId = await defaultOrganizationId(page);
  const res = await page.request.get(
    `${BACKEND_URL}/v1/team?organizationId=${organizationId}`,
  );
  const teamId = (await res.json()).results[0].id;
  const integrationsTab = page.getByRole('tab', { name: 'Integrations' });

  await page.goto(`/#/team/${teamId}`);
  await integrationsTab.click();
  await expect(integrationsTab).toHaveAttribute('aria-selected', 'true');
  await page.goBack();
  await expect(integrationsTab).toHaveAttribute('aria-selected', 'false');
  await page.goForward();
  await expect(integrationsTab).toHaveAttribute('aria-selected', 'true');
});

test('unknown ids show a not found message', async ({ page }) => {
  const missing = '00000000-0000-4000-8000-000000000000';
  await page.goto(`/#/organization/${missing}`);
  await expect(page.getByText('Organization Not Found')).toBeVisible();
  await page.goto(`/#/team/${missing}`);
  await expect(page.getByText('Team Not Found')).toBeVisible();
});

test("a member's permissions are switched on in plain words", async ({
  page,
}) => {
  // Someone who isn't the owner, so their permissions can change
  await seedUser(db, 'member@example.com');
  const memberId = await getUserId(db, 'member@example.com');
  await db.query('DELETE FROM organization_grant WHERE user_id = $1', [
    memberId,
  ]);
  const [{ id: organizationId }] = (
    await db.query('SELECT id FROM organization WHERE is_default')
  ).rows;

  await page.goto(`/#/organization/${organizationId}?tab=members`);
  await page
    .getByRole('button', { name: 'Permissions for member@example.com' })
    .click();
  const configs = page.getByRole('switch', { name: /Manage configs/ });
  await expect(configs).not.toBeChecked();

  await configs.click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Permissions saved.')).toBeVisible();

  const { rows } = await db.query(
    `SELECT permission FROM organization_grant WHERE user_id = $1
     AND permission = 'embeddingConfig.create' AND deleted_at IS NULL`,
    [memberId],
  );
  expect(rows).toHaveLength(1);

  // Saved: a reload shows it on
  await page.reload();
  await expect(
    page.getByRole('switch', { name: /Manage configs/ }),
  ).toBeChecked();
});

test('an owner shares an integration with a team, and stops sharing it', async ({
  page,
}) => {
  const userId = await getUserId(db, userMock.email);
  const integrationId = await seedUserIntegration(db, userId, {
    name: 'Work Crawler',
  });
  const [{ id: teamId }] = (
    await db.query(
      `SELECT t.id FROM team t JOIN organization o ON o.id = t.organization_id
       WHERE o.is_default AND t.is_default`,
    )
  ).rows;

  await page.goto(`/#/team/${teamId}`);
  await page.getByRole('tab', { name: 'Integrations' }).click();
  await expect(page.getByText('Nothing shared yet')).toBeVisible();

  await page.getByRole('button', { name: 'Share an Integration' }).click();
  await page.locator('#share-integration').click();
  await page.getByRole('option', { name: 'Work Crawler' }).click();
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Work Crawler' }),
  ).toBeVisible();

  // The integration's page lists the team
  await page.goto(`/#/user-integration/${integrationId}`);
  await expect(page.getByRole('link', { name: 'Main' })).toBeVisible();
  await page.getByRole('button', { name: 'Stop sharing with Main' }).click();
  await expect(page.getByText('Not shared with any team.')).toBeVisible();
});

test('an admin chooses the configs someone searches with', async ({ page }) => {
  const ragConfig = await createConfigViaApi(page, 'rag-config', {
    name: 'Family summary',
  });
  const jane = await seedPerson();
  const [{ id: organizationId }] = (
    await db.query('SELECT id FROM organization WHERE is_default')
  ).rows;

  await page.goto(`/#/organization/${organizationId}?tab=members`);
  await page.getByRole('tab', { name: 'Members' }).click();
  await page.getByRole('button', { name: 'Settings for Jane Doe' }).click();
  await expect(
    page.getByRole('heading', { name: 'Settings for Jane Doe' }),
  ).toBeVisible();
  await page.locator('#select-defaultRagConfigId').click();
  await page.getByRole('option', { name: 'Family summary' }).click();
  await expect(
    page.getByText('Search default Summary config updated.'),
  ).toBeVisible();

  const { rows } = await db.query(
    'SELECT user_id, default_rag_config_id FROM user_setting WHERE default_rag_config_id IS NOT NULL',
  );
  expect(rows).toEqual([
    { user_id: jane.id, default_rag_config_id: ragConfig.id },
  ]);
});

// Who may change whose permissions (Trello FE0TfPQU)
async function signInAs(
  page: Page,
  email: string,
  permissions: string[],
): Promise<string> {
  await seedUser(db, email);
  const userId = await getUserId(db, email);
  await db.query('DELETE FROM organization_grant WHERE user_id = $1', [userId]);
  for (const permission of permissions) {
    await db.query(
      `INSERT INTO organization_grant (organization_id, user_id, permission)
       SELECT id, $1, $2 FROM organization WHERE is_default`,
      [userId, permission],
    );
  }
  await skipFirstRunTutorial(db, userId);
  await page.context().clearCookies();
  await login(page, email);
  const [{ id }] = (
    await db.query('SELECT id FROM organization WHERE is_default')
  ).rows;
  return id;
}

test('nobody can change their own permissions, even an admin', async ({
  page,
}) => {
  const organizationId = await signInAs(page, 'admin@example.com', ['*']);

  await page.goto(`/#/organization/${organizationId}?tab=members`);
  await page
    .getByRole('button', { name: 'Permissions for admin@example.com' })
    .click();
  await expect(
    page.getByText("You can't change your own permissions."),
  ).toBeVisible();
  await expect(page.getByRole('switch', { name: /^Admin/ })).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Save', exact: true }),
  ).toHaveCount(0);
});

test("someone who isn't an admin can only give what they have", async ({
  page,
}) => {
  await seedUser(db, 'member@example.com');
  const memberId = await getUserId(db, 'member@example.com');
  await db.query('DELETE FROM organization_grant WHERE user_id = $1', [
    memberId,
  ]);
  // user.read.others, so the member list can show who's who
  const organizationId = await signInAs(page, 'manager@example.com', [
    'organizationGrant.read',
    'organizationGrant.update',
    'user.read.others',
  ]);

  await page.goto(`/#/organization/${organizationId}?tab=members`);
  await page
    .getByRole('button', { name: 'Permissions for member@example.com' })
    .click();

  // Admin can't be given, and a switch they don't hold is locked off
  await expect(page.getByRole('switch', { name: /^Admin/ })).toBeDisabled();
  await expect(
    page.getByRole('switch', { name: /Manage configs/ }),
  ).toBeDisabled();

  // What they hold themselves can still be given
  const permissions = page.getByRole('switch', {
    name: /Change permissions/,
  });
  await expect(permissions).toBeEnabled();
  await permissions.click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Permissions saved.')).toBeVisible();
});
