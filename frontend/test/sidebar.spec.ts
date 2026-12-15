import { test, expect, type Page } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase, getUserId } from './util/database';
import { login, seedUser, userMock } from './util/user.mock';
import { skipFirstRunTutorial } from './util/seed';

// The sidebar only shows what someone's teams let them use (Trello 8rgMr2wW)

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

const ADMIN_ONLY_LINKS = [
  'Embedding Configs',
  'Summary Configs',
  'Agent Configs',
  'Rerank Configs',
  'Citation Configs',
  'API Keys',
  'OAuth Tokens',
  'Users',
  'Organizations',
  'Teams',
];

const sidebarLink = (page: Page, name: string) =>
  page.locator('[data-sidebar="menu-button"]', { hasText: name }).first();

test('an admin sees every link', async ({ page }) => {
  await seedUser(db);
  await skipFirstRunTutorial(db, await getUserId(db, userMock.email));
  await login(page);
  await page.goto('/#/search');

  await expect(sidebarLink(page, 'Search History')).toBeVisible();
  for (const name of ADMIN_ONLY_LINKS) {
    await expect(sidebarLink(page, name)).toBeVisible();
  }
});

test('someone who only searches sees a simple sidebar', async ({ page }) => {
  // Someone else owns the organization, so they're a plain member
  await seedUser(db, 'owner@example.com');
  await seedUser(db);
  const userId = await getUserId(db, userMock.email);
  await skipFirstRunTutorial(db, userId);
  // No grants: only the baseline every member holds (Trello pdbQfza6)
  await db.query('DELETE FROM organization_grant WHERE user_id = $1', [userId]);
  await login(page);
  await page.goto('/#/search');

  await expect(sidebarLink(page, 'Search History')).toBeVisible();
  await expect(sidebarLink(page, 'My Integrations')).toBeVisible();
  await expect(sidebarLink(page, 'Settings')).toBeVisible();
  for (const name of ADMIN_ONLY_LINKS) {
    await expect(sidebarLink(page, name)).toHaveCount(0);
  }
  await expect(page.getByText('Configs', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Admin', { exact: true })).toHaveCount(0);
});
