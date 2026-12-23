import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase, getUserId } from './util/database';
import { seedAndLogin, userMock } from './util/user.mock';
import { seedUserSession } from './util/seed';
import { expectGuardedRouteRendered } from './util/render';
import { expectBackAndForwardFollowPaging } from './util/history';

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

test('user-session page renders', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await seedAndLogin(db, page);
  await expectGuardedRouteRendered(page, 'user-session', pageErrors);
});

test('user-session page lists the current session', async ({ page }) => {
  // Logging in creates a session row, which the page marks as current.
  await seedAndLogin(db, page);

  await page.goto('/#/user-session');

  await expect(page.getByText('Current Session')).toBeVisible();
});

test('deletes a session through the UI', async ({ page }) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  await seedUserSession(db, userId);

  await page.goto('/#/user-session');

  // The seeded (non-current) session shows up as its own row.
  await expect(page.getByText('Seeded Device')).toBeVisible();

  // Delete that specific row (not the current session), then confirm in the
  // AlertDialog.
  await page
    .locator('li', { hasText: 'Seeded Device' })
    .getByRole('button', { name: 'Delete' })
    .click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete Session' })
    .click();

  await expect(page.getByText('Seeded Device')).toHaveCount(0);
  // The current session survived the delete.
  await expect(page.getByText('Current Session')).toBeVisible();
});

test('back and forward follow the page', async ({ page }) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  for (let n = 1; n <= 11; n++) {
    await seedUserSession(db, userId, {
      sessionId: `seeded-session-${n}`,
      userAgent: `Seeded Device ${n}`,
    });
  }

  await page.goto('/#/user-session');
  await expectBackAndForwardFollowPaging(page);
});
