import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { BACKEND_URL, createDbClient, clearDatabase } from './util/database';
import { login, seedAndLogin, seedUser } from './util/user.mock';

// Joining an organization always takes a yes from the person invited: an
// existing account logs in and accepts or declines, and only as the invited
// email. Signing up from a link is in users.spec.ts.

let db: Client;

test.beforeAll(async () => {
  db = createDbClient();
  await db.connect();
});

test.afterAll(async () => {
  await db.end();
});

const JANE = 'jane@example.com';
const BOB = 'bob@example.com';
const PASSWORD = 'Passw0rd!23';

let acmeId: string;
let link: string;

// The signed-in admin makes Acme and invites Jane to it. Jane and Bob have
// accounts already, in the default organization only.
test.beforeEach(async ({ page }) => {
  await clearDatabase(db);
  await seedAndLogin(db, page);
  await seedUser(db, JANE, PASSWORD, 'Jane Doe');
  await seedUser(db, BOB, PASSWORD, 'Bob Roe');

  const organization = await page.request.post(
    `${BACKEND_URL}/v1/organization`,
    {
      data: { name: 'Acme' },
    },
  );
  expect(organization.status(), await organization.text()).toBe(201);
  acmeId = (await organization.json()).result.id;
  const [{ id: teamId }] = (
    await db.query(
      'SELECT id FROM team WHERE organization_id = $1 AND is_default',
      [acmeId],
    )
  ).rows;

  const invitation = await page.request.post(
    `${BACKEND_URL}/v1/invitation?organizationId=${acmeId}`,
    { data: { email: JANE, teamId } },
  );
  expect(invitation.status(), await invitation.text()).toBe(201);
  link = `/#/invite/${(await invitation.json()).result.id}`;
});

async function inAcme(email: string): Promise<boolean> {
  const { rows } = await db.query(
    `SELECT 1 FROM organization_user ou JOIN "user" u ON u.id = ou.user_id
     WHERE u.email = $1 AND ou.organization_id = $2`,
    [email, acmeId],
  );
  return rows.length > 0;
}

test('an existing account logs in from the link and accepts', async ({
  browser,
}) => {
  const context = await browser.newContext();
  const jane = await context.newPage();

  // Signed out: the link says to log in, and comes back after
  await jane.goto(link);
  await expect(jane.getByRole('heading', { name: 'Join Acme' })).toBeVisible();
  await jane.getByRole('link', { name: 'Log In to Accept' }).click();
  await jane.getByPlaceholder('Email').fill(JANE);
  await jane.getByPlaceholder('Password').fill(PASSWORD);
  await jane.getByRole('button', { name: 'Log In' }).click();

  await expect(jane).toHaveURL(new RegExp(link.replace('/#', '#')));
  await jane.getByRole('button', { name: 'Accept Invitation' }).click();
  await expect(jane).toHaveURL(new RegExp(`organizationId=${acmeId}`));
  expect(await inAcme(JANE)).toBe(true);
  await context.close();
});

test('declining leaves them out and uses the link up', async ({ browser }) => {
  const context = await browser.newContext();
  const jane = await context.newPage();
  await login(jane, JANE, PASSWORD);

  await jane.goto(link);
  await jane.getByRole('button', { name: 'Decline' }).click();
  await expect(jane).toHaveURL(/#\/search/);
  expect(await inAcme(JANE)).toBe(false);

  await jane.goto(link);
  await expect(
    jane.getByRole('heading', { name: 'Invitation Not Found' }),
  ).toBeVisible();
  await context.close();
});

test('someone else signed in can neither accept nor decline it', async ({
  browser,
}) => {
  const bob = await (await browser.newContext()).newPage();
  await login(bob, BOB, PASSWORD);

  await bob.goto(link);
  await expect(bob.getByTestId('invite-mismatch')).toContainText(
    `this invitation is for ${JANE}`,
  );
  await expect(
    bob.getByRole('button', { name: 'Accept Invitation' }),
  ).toHaveCount(0);

  // The server refuses it too, whatever the page shows
  const id = link.split('/').pop();
  const accepted = await bob.request.post(
    `${BACKEND_URL}/v1/invitation/${id}/accept`,
  );
  expect(accepted.status()).toBe(403);
  expect(await inAcme(BOB)).toBe(false);

  // Switching to the invited account goes through logging in and back
  await bob.getByRole('button', { name: `Log In as ${JANE}` }).click();
  await bob.getByPlaceholder('Email').fill(JANE);
  await bob.getByPlaceholder('Password').fill(PASSWORD);
  await bob.getByRole('button', { name: 'Log In' }).click();
  await bob.getByRole('button', { name: 'Accept Invitation' }).click();
  await expect(bob).toHaveURL(new RegExp(`organizationId=${acmeId}`));
  expect(await inAcme(JANE)).toBe(true);
  await bob.context().close();
});

test('an expired link says so', async ({ page }) => {
  await db.query("UPDATE invitation SET expires_at = now() - interval '1 day'");
  await page.goto(link);
  await expect(
    page.getByRole('heading', { name: 'Invitation Expired' }),
  ).toBeVisible();
});

test("someone already in the organization can't be invited to it", async ({
  page,
}) => {
  const [{ id: teamId }] = (
    await db.query(
      'SELECT id FROM team WHERE organization_id = $1 AND is_default',
      [acmeId],
    )
  ).rows;
  // The signed-in admin made Acme, so they are in it
  const res = await page.request.post(
    `${BACKEND_URL}/v1/invitation?organizationId=${acmeId}`,
    { data: { email: 'playwright@example.com', teamId } },
  );
  expect(res.status()).toBe(409);
  expect((await res.json()).code).toBe('ALREADY_MEMBER');
});
