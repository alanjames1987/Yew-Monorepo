import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase, getUserId } from './util/database';
import { seedAndLogin, userMock } from './util/user.mock';
import { seedOAuthConsent } from './util/seed';
import { expectBackAndForwardFollowPaging } from './util/history';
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

test('oauth-consent page renders', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await seedAndLogin(db, page);
  await expectGuardedRouteRendered(page, 'oauth-consent', pageErrors);
});

test('revokes an oauth consent through the UI', async ({ page }) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  await seedOAuthConsent(db, userId, 'Test MCP Client');

  await page.goto('/#/oauth-consent');

  // The consent row renders with its client name once data has loaded.
  await expect(page.getByText('Test MCP Client')).toBeVisible();

  // Open the confirmation dialog, then confirm the revoke.
  await page.getByRole('button', { name: 'Revoke', exact: true }).click();
  await page.getByRole('button', { name: 'Revoke Access' }).click();

  // After a successful revoke the consent is removed from the list.
  await expect(page.getByText('Test MCP Client')).toBeHidden();
});

test('back and forward follow the page', async ({ page }) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  for (let n = 1; n <= 11; n++) {
    await seedOAuthConsent(db, userId, `MCP Client ${n}`, `test-client-${n}`);
  }

  await page.goto('/#/oauth-consent');
  await expectBackAndForwardFollowPaging(page);
});
