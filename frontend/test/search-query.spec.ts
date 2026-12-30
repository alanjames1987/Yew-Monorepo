import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase, getUserId } from './util/database';
import { seedAndLogin, userMock } from './util/user.mock';
import {
  createConfigViaApi,
  skipFirstRunTutorial,
  FIRST_ORGANIZATION,
} from './util/seed';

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

async function seedSearchQuery(userId: string, q: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO search_query (user_id, organization_id, query, source)
     VALUES ($1, ${FIRST_ORGANIZATION}, $2, 'api') RETURNING id`,
    [userId, JSON.stringify({ q })],
  );
  return rows[0].id;
}

// mR5ZwVFt: opening a Search History item puts its id in the URL, a hard
// refresh reopens it, and closing it drops the id.
test('search history detail survives a hard refresh', async ({ page }) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  await skipFirstRunTutorial(db, userId);
  const id = await seedSearchQuery(userId, 'have you seen this snail');

  await page.goto('/#/search-query');
  await page.getByText('have you seen this snail').first().click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Search Detail')).toBeVisible();
  await expect.poll(() => page.url()).toContain(`id=${id}`);

  await page.reload();
  await expect(sheet.getByText('Search Detail')).toBeVisible();
  await expect(
    sheet.getByText('have you seen this snail').first(),
  ).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  expect(page.url()).not.toContain(`id=${id}`);
});

// 0IezEimu: the detail sheet loads the summary and agent answer generated for
// that search, with a message for whichever doesn't exist.
test('search history detail shows the generated summary and agent answer', async ({
  page,
}) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  const ragConfig = await createConfigViaApi(page, 'rag-config', {
    name: 'History summary',
  });
  const agentConfig = await createConfigViaApi(page, 'agent-config', {
    name: 'History agent',
  });

  const withBoth = await seedSearchQuery(userId, 'gary runs away');
  await db.query(
    `INSERT INTO rag_output
       (user_id, organization_id, search_query_id, rag_config_id, output)
     VALUES ($1, ${FIRST_ORGANIZATION}, $2, $3, $4)`,
    [userId, withBoth, ragConfig.id, 'Gary leaves for **Rock Bottom**.'],
  );
  await db.query(
    `INSERT INTO agent_output
       (user_id, organization_id, search_query_id, agent_config_id, output)
     VALUES ($1, ${FIRST_ORGANIZATION}, $2, $3, $4)`,
    [userId, withBoth, agentConfig.id, 'That is Have You Seen This Snail?'],
  );
  const withNeither = await seedSearchQuery(userId, 'nothing generated here');

  await page.goto(`/#/search-query?id=${withBoth}`);
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Gary leaves for')).toBeVisible();
  await expect(
    sheet.locator('strong', { hasText: 'Rock Bottom' }),
  ).toBeVisible();
  await expect(
    sheet.getByText('That is Have You Seen This Snail?'),
  ).toBeVisible();
  await expect(sheet.getByTestId('output-skeleton')).toHaveCount(0);

  await page.goto(`/#/search-query?id=${withNeither}`);
  await page.reload();
  await expect(
    sheet.getByText('No summary was generated for this search.'),
  ).toBeVisible();
  await expect(
    sheet.getByText('No agent answer was generated for this search.'),
  ).toBeVisible();
});

// cMePj5Gj: the detail sheet has a Close button in its footer that stays on
// screen while the body scrolls.
test('search history detail closes from its footer button', async ({
  page,
}) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  await skipFirstRunTutorial(db, userId);
  const id = await seedSearchQuery(userId, 'snail '.repeat(2000).trim());

  await page.goto(`/#/search-query?id=${id}`);
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Search Detail')).toBeVisible();
  const close = sheet
    .locator('[data-slot="sheet-footer"]')
    .getByRole('button', { name: 'Close' });
  await expect(close).toBeInViewport();

  await close.click();
  await expect(sheet).toBeHidden();
  expect(page.url()).not.toContain(`id=${id}`);
});

// JdxZUjj2: the source filter is kept in the address as the backend's
// inSources, and back and forward follow it and the open detail
test('back and forward follow the source filter and the detail', async ({
  page,
}) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  await skipFirstRunTutorial(db, userId);
  await seedSearchQuery(userId, 'searched in the app');
  await db.query(
    `INSERT INTO search_query (user_id, organization_id, query, source)
     VALUES ($1, ${FIRST_ORGANIZATION}, $2, 'mcp')`,
    [userId, JSON.stringify({ q: 'searched by an agent' })],
  );
  const fromApp = page.getByRole('cell', { name: 'searched in the app' });
  const fromAgent = page.getByRole('cell', { name: 'searched by an agent' });
  const sheet = page.getByRole('dialog');

  await page.goto('/#/search-query');
  await expect(fromApp).toBeVisible();
  await page.getByRole('button', { name: 'MCP' }).click();
  await expect(fromApp).toBeHidden();
  await expect(page).toHaveURL(/inSources=mcp/);

  await fromAgent.click();
  await expect(sheet.getByText('Search Detail')).toBeVisible();

  await page.goBack();
  await expect(sheet).toBeHidden();
  await expect(fromApp).toBeHidden();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'All' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(fromApp).toBeVisible();

  await page.goForward();
  await expect(fromApp).toBeHidden();
  await page.goForward();
  await expect(sheet.getByText('searched by an agent').first()).toBeVisible();
});
