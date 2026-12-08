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

async function post(page: Page, path: string, data: object): Promise<any> {
  const res = await page.request.post(`${BACKEND_URL}/v1/${path}`, { data });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()).result;
}

const seedOrganization = (page: Page, name = 'Acme') =>
  post(page, 'organization', { name });

// Joins the default organization, like any new account.
const seedPerson = (
  page: Page,
  name = 'Jane Doe',
  email = 'jane@example.com',
) => post(page, 'user', { name, email, password: 'Passw0rd!23' });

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
  await seedPerson(page);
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

test('adds someone to an organization and a team, then removes them', async ({
  page,
}) => {
  const { id } = await seedOrganization(page);
  const team = await post(page, 'team', {
    organizationId: id,
    name: 'Finance',
  });
  await seedPerson(page);

  // not in the organization yet, so can't be put on its team
  await page.goto(`/#/team/${team.id}`);
  await page.getByRole('button', { name: 'Add Member' }).click();
  await page.locator('#member-user').click();
  await expect(page.getByRole('option')).toHaveCount(1);
  await expect(page.getByRole('option', { name: /Jane/ })).toHaveCount(0);

  await page.goto(`/#/organization/${id}`);
  await page.getByRole('tab', { name: 'Members' }).click();
  await page.getByRole('button', { name: 'Add Member' }).click();
  await page.locator('#member-user').click();
  await page.getByRole('option', { name: /Jane Doe/ }).click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('jane@example.com')).toBeVisible();

  await page.goto(`/#/team/${team.id}`);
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
  await page.goto(`/#/team/${team.id}`);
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
  await page.getByRole('button', { name: 'Add Member' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Add Member' })).toBeVisible();
});

test('unknown ids show a not found message', async ({ page }) => {
  const missing = '00000000-0000-4000-8000-000000000000';
  await page.goto(`/#/organization/${missing}`);
  await expect(page.getByText('Organization Not Found')).toBeVisible();
  await page.goto(`/#/team/${missing}`);
  await expect(page.getByText('Team Not Found')).toBeVisible();
});

test('gives someone permissions, with a preview of whose things they reach', async ({
  page,
}) => {
  const jane = await seedPerson(page);
  const [{ id: organizationId }] = (
    await db.query('SELECT id FROM organization WHERE is_default')
  ).rows;

  await page.goto(`/#/organization/${organizationId}`);
  await page.getByRole('tab', { name: 'Members' }).click();
  const janeRow = page.getByRole('listitem').filter({ hasText: jane.email });
  await expect(janeRow.getByTestId('permission-summary')).toHaveText(
    'No permissions',
  );

  await page.getByRole('button', { name: 'Permissions for Jane Doe' }).click();
  const dialog = page.getByTestId('permission-dialog');
  await expect(dialog).toBeVisible();
  const integrations = dialog.getByTestId('reach-userIntegration');
  await expect(integrations).toHaveText('Nobody');

  // Nothing -> their own -> their own and others'
  const cell = dialog.getByTestId('cell-userIntegration.readMany');
  await cell.click();
  await expect(cell).toHaveText('Own');
  await expect(integrations).toHaveText('Jane Doe (own)');
  await cell.click();
  await expect(cell).toHaveText("Own + others'");
  await expect(integrations).toContainText(userMock.email);

  await expect(dialog.getByText('2 added, 0 removed')).toBeVisible();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(janeRow.getByTestId('permission-summary')).toHaveText(
    '2 permissions',
  );

  // Saved: reopening shows the same cell
  await page.getByRole('button', { name: 'Permissions for Jane Doe' }).click();
  await expect(
    page
      .getByTestId('permission-dialog')
      .getByTestId('cell-userIntegration.readMany'),
  ).toHaveText("Own + others'");
});
