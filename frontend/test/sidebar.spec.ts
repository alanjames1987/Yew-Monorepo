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
  await seedUser(db);
  const userId = await getUserId(db, userMock.email);
  await skipFirstRunTutorial(db, userId);
  // Only on a team that searches their own integrations
  await db.query('DELETE FROM team_user WHERE user_id = $1', [userId]);
  const [team] = (
    await db.query(
      `INSERT INTO team (organization_id, name, is_default)
       SELECT id, 'Searchers', false FROM organization WHERE is_default
       RETURNING id, organization_id`,
    )
  ).rows;
  await db.query(
    `INSERT INTO team_grant (team_id, permission) VALUES
     ($1, 'search.results'), ($1, 'searchQuery.readMany'),
     ($1, 'userIntegration.readMany'), ($1, 'userIntegration.createOne')`,
    [team.id],
  );
  await db.query(
    'INSERT INTO team_user (organization_id, team_id, user_id) VALUES ($1, $2, $3)',
    [team.organization_id, team.id, userId],
  );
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
