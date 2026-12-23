import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase, getUserId } from './util/database';
import { login, seedAndLogin, seedUser, userMock } from './util/user.mock';
import {
  seedUserIntegration,
  seedContent,
  createConfigViaApi,
  skipFirstRunTutorial,
} from './util/seed';
import { BACKEND_URL } from './util/database';
import { indexSearchContent, clearSearchContent } from './util/opensearch';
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
  // Search reads from OpenSearch, so clear both stores for atomicity.
  await clearDatabase(db);
  await clearSearchContent();
});

test('search page renders', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await seedAndLogin(db, page);
  await expectGuardedRouteRendered(page, 'search', pageErrors);
});

test('search returns and renders a matching result', async ({ page }) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  const userIntegrationId = await seedUserIntegration(db, userId, {
    name: 'Search Source',
  });
  // Index a document in OpenSearch (owned by the logged-in user) with a
  // distinctive term so the query matches only it. Functional, not quality:
  // we only assert the result renders.
  await indexSearchContent({
    userId,
    userIntegrationId,
    title: 'Zebraphone Quarterly',
    body: 'the zebraphone revenue report for Q3',
  });

  await page.goto('/#/search');
  const input = page.locator('input[aria-label="Search query"]').first();
  await input.fill('zebraphone');
  await input.press('Enter');

  await expect(page.getByText('Zebraphone Quarterly')).toBeVisible();
});

// z8HBGUFF: the content sidebar's record lives in the URL, so a hard refresh
// on #/search?userIntegrationContentId=... reopens it, and closing it drops
// the param again.
test('content sidebar restores from the URL and clears it on close', async ({
  page,
}) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  const userIntegrationId = await seedUserIntegration(db, userId, {
    domain: 'ftp',
    name: 'Sidebar Source',
  });
  const contentId = await seedContent(db, userId, userIntegrationId, {
    domain: 'ftp',
    title: 'Snail Notes',
    body: 'Gary ran away to Rock Bottom',
  });

  await page.goto(`/#/search?userIntegrationContentId=${contentId}`);
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Gary ran away to Rock Bottom')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  expect(page.url()).not.toContain('userIntegrationContentId');
});

test('content sidebar closes from its footer button', async ({ page }) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  const userIntegrationId = await seedUserIntegration(db, userId, {
    domain: 'ftp',
    name: 'Sidebar Source',
  });
  const contentId = await seedContent(db, userId, userIntegrationId, {
    domain: 'ftp',
    title: 'Long Notes',
    body: 'A very long line of notes\n'.repeat(200),
  });

  await page.goto(`/#/search?userIntegrationContentId=${contentId}`);
  const sheet = page.getByRole('dialog');
  const close = sheet
    .locator('[data-slot="sheet-footer"]')
    .getByRole('button', { name: 'Close' });
  // The body scrolls, so the footer stays on screen however long it is.
  await expect(close).toBeInViewport();

  await close.click();
  await expect(sheet).toBeHidden();
  expect(page.url()).not.toContain('userIntegrationContentId');
});

// qpjOXRxe: a search is a saved record first. The URL holds only its id,
// pages reuse it, and a summary is always stored against the search it
// summarized.
function searchQueryIdFrom(url: string): string | null {
  const hash = new URL(url).hash;
  const query = hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '';
  return new URLSearchParams(query).get('searchQueryId');
}

async function searchFor(page: import('@playwright/test').Page, q: string) {
  const input = page.locator('input[aria-label="Search query"]').first();
  await input.fill(q);
  await input.press('Enter');
}

async function countRows(sql: string, params: unknown[] = []) {
  const { rows } = await db.query<{ c: number }>(sql, params);
  return Number(rows[0].c);
}

test('each summary is stored against the search it summarized', async ({
  page,
}) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  await skipFirstRunTutorial(db, userId);
  const userIntegrationId = await seedUserIntegration(db, userId);
  await indexSearchContent({
    userId,
    userIntegrationId,
    title: 'Zebraphone Quarterly',
    body: 'the zebraphone revenue report',
  });
  await indexSearchContent({
    userId,
    userIntegrationId,
    title: 'Quokka Notes',
    body: 'the quokka field notes',
  });
  const ragConfig = await createConfigViaApi(page, 'rag-config', {
    name: 'Linking summary',
  });
  const setting = await page.request.patch(`${BACKEND_URL}/v1/user-setting`, {
    data: { defaultRagConfigId: ragConfig.id },
  });
  expect(setting.ok()).toBeTruthy();

  await page.goto('/#/search');
  await searchFor(page, 'zebraphone');
  await expect(page.getByText('Zebraphone Quarterly')).toBeVisible();
  const first = searchQueryIdFrom(page.url());
  expect(first).toBeTruthy();
  await expect
    .poll(() =>
      countRows(
        'SELECT count(*) AS c FROM rag_output WHERE search_query_id = $1',
        [first],
      ),
    )
    .toBe(1);

  await searchFor(page, 'quokka');
  await expect(page.getByText('Quokka Notes')).toBeVisible();
  const second = searchQueryIdFrom(page.url());
  expect(second).toBeTruthy();
  expect(second).not.toBe(first);
  await expect
    .poll(() =>
      countRows(
        'SELECT count(*) AS c FROM rag_output WHERE search_query_id = $1',
        [second],
      ),
    )
    .toBe(1);
  // The first search still has exactly its own summary - the second one
  // didn't land on it (the old off-by-one bug).
  expect(
    await countRows(
      'SELECT count(*) AS c FROM rag_output WHERE search_query_id = $1',
      [first],
    ),
  ).toBe(1);
});

test('paging reuses the search and a hard refresh restores it', async ({
  page,
}) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  await skipFirstRunTutorial(db, userId);
  const userIntegrationId = await seedUserIntegration(db, userId);
  for (let i = 1; i <= 12; i++) {
    await indexSearchContent({
      userId,
      userIntegrationId,
      title: `Zebraphone Report ${i}`,
      body: `zebraphone report number ${i}`,
    });
  }

  await page.goto('/#/search');
  await searchFor(page, 'zebraphone');
  await expect(page.getByText('Zebraphone Report').first()).toBeVisible();
  const id = searchQueryIdFrom(page.url());
  expect(id).toBeTruthy();

  await page.getByRole('button', { name: 'Go to next page' }).click();
  await expect.poll(() => page.url()).toContain('page=2');
  expect(searchQueryIdFrom(page.url())).toBe(id);
  const titles = page.getByText(/^Zebraphone Report \d+$/);
  await expect(titles).toHaveCount(2);
  expect(await countRows('SELECT count(*) AS c FROM search_query')).toBe(1);

  await page.reload();
  await expect(
    page.locator('input[aria-label="Search query"]').first(),
  ).toHaveValue('zebraphone');
  await expect(titles).toHaveCount(2);
  expect(searchQueryIdFrom(page.url())).toBe(id);
  expect(await countRows('SELECT count(*) AS c FROM search_query')).toBe(1);
});

test("someone who can't see configs gets summaries from the configs an admin chose", async ({
  page,
}) => {
  // The admin makes a summary config; Megan can't see configs
  await seedAndLogin(db, page);
  const ragConfig = await createConfigViaApi(page, 'rag-config', {
    name: 'Family summary',
  });
  // Megan is a plain member: no grants, so only the baseline, which
  // doesn't include seeing configs (Trello pdbQfza6)
  await seedUser(db, 'megan@example.com');
  const meganId = await getUserId(db, 'megan@example.com');
  await db.query('DELETE FROM organization_grant WHERE user_id = $1', [
    meganId,
  ]);
  await skipFirstRunTutorial(db, meganId);
  // The admin puts it in her settings
  const setConfig = await page.request.patch(`${BACKEND_URL}/v1/user-setting`, {
    data: { userId: meganId, defaultRagConfigId: ragConfig.id },
  });
  expect(setConfig.ok(), await setConfig.text()).toBeTruthy();
  const userIntegrationId = await seedUserIntegration(db, meganId);
  await indexSearchContent({
    userId: meganId,
    userIntegrationId,
    title: 'Garden Plans',
    body: 'the tomato garden plans',
  });

  await page.context().clearCookies();
  await login(page, 'megan@example.com');
  const configs = await page.request.get(`${BACKEND_URL}/v1/rag-config`);
  expect(configs.status()).toBe(403);

  await page.goto('/#/search');
  await searchFor(page, 'tomato');
  await expect(page.getByText('Garden Plans').first()).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Summary' })).toBeVisible();

  const searchQueryId = searchQueryIdFrom(page.url());
  await expect
    .poll(() =>
      countRows(
        `SELECT count(*) AS c FROM rag_output
         WHERE search_query_id = $1 AND rag_config_id = $2`,
        [searchQueryId, ragConfig.id],
      ),
    )
    .toBe(1);
});

// JdxZUjj2: a search, its page and the content sidebar are written to the
// address with pushState, and back and forward follow all three
test('back and forward follow the search, its page and the sidebar', async ({
  page,
}) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  await skipFirstRunTutorial(db, userId);
  const userIntegrationId = await seedUserIntegration(db, userId);
  for (let i = 1; i <= 12; i++) {
    await indexSearchContent({
      userId,
      userIntegrationId,
      title: `Zebraphone Report ${i}`,
      body: `zebraphone report number ${i}`,
    });
  }
  await indexSearchContent({
    userId,
    userIntegrationId,
    title: 'Quokkaphone Memo',
    body: 'quokkaphone memo',
  });
  const input = page.locator('input[aria-label="Search query"]').first();
  const zebra = page.getByText(/^Zebraphone Report \d+$/);
  const quokka = page.getByText('Quokkaphone Memo').first();

  await page.goto('/#/search');
  await searchFor(page, 'zebraphone');
  await expect(zebra).toHaveCount(10);
  await page.getByRole('button', { name: 'Go to next page' }).click();
  await expect(zebra).toHaveCount(2);
  await searchFor(page, 'quokkaphone');
  await expect(quokka).toBeVisible();

  // Back to the second page of the first search
  await page.goBack();
  await expect(input).toHaveValue('zebraphone');
  await expect(zebra).toHaveCount(2);
  await expect(quokka).toBeHidden();
  // Its first page
  await page.goBack();
  await expect(zebra).toHaveCount(10);
  // The empty search page
  await page.goBack();
  await expect(input).toHaveValue('');
  await expect(zebra).toHaveCount(0);

  await page.goForward();
  await expect(input).toHaveValue('zebraphone');
  await expect(zebra).toHaveCount(10);
  await page.goForward();
  await page.goForward();
  await expect(input).toHaveValue('quokkaphone');
  await expect(quokka).toBeVisible();
});

test('back and forward close and reopen the content sidebar', async ({
  page,
}) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  await skipFirstRunTutorial(db, userId);
  const userIntegrationId = await seedUserIntegration(db, userId, {
    domain: 'ftp',
    name: 'Sidebar Source',
  });
  const contentId = await seedContent(db, userId, userIntegrationId, {
    domain: 'ftp',
    title: 'Snail Notes',
    body: 'Gary ran away to Rock Bottom',
  });
  const sheet = page.getByRole('dialog');
  const body = sheet.getByText('Gary ran away to Rock Bottom');

  await page.goto(`/#/search?userIntegrationContentId=${contentId}`);
  await expect(body).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  await page.goBack();
  await expect(body).toBeVisible();
  await page.goForward();
  await expect(sheet).toBeHidden();
});
