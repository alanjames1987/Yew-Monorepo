import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase, getUserId } from './util/database';
import { seedAndLogin, userMock } from './util/user.mock';
import {
  seedUserIntegration,
  seedContent,
  createConfigViaApi,
  skipFirstRunTutorial,
} from './util/seed';
import { expectBackAndForwardFollowPaging } from './util/history';

// The dynamic /user-integration/:id route. With no matching integration it
// renders its "Integration Not Found" state - which is enough to prove the
// page mounts and handles a missing id (a fresh DB has no integrations).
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

test('user-integration detail page renders (not-found state)', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await seedAndLogin(db, page);
  await page.goto('/#/user-integration/00000000-0000-4000-8000-000000000000');

  await expect(
    page.getByRole('heading', { name: 'Integration Not Found' }),
  ).toBeVisible();
  expect(pageErrors, 'page errors on user-integration/:id').toEqual([]);
});

test('user-integration detail renders with data', async ({ page }) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  const id = await seedUserIntegration(db, userId, {
    name: 'My Detail Integration',
  });

  await page.goto(`/#/user-integration/${id}`);

  // The detail header renders the integration's name once it loads, and the
  // not-found state must NOT appear for a real, owned integration.
  await expect(
    page.getByRole('heading', { name: 'My Detail Integration' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Integration Not Found' }),
  ).toHaveCount(0);
});

test('detail page lists seeded content', async ({ page }) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  const id = await seedUserIntegration(db, userId, { name: 'Content Host' });
  await seedContent(db, userId, id, { title: 'Seeded Content Item' });

  await page.goto(`/#/user-integration/${id}`);

  // The content list renders each item's title as an <h3> heading.
  await expect(
    page.getByRole('heading', { name: 'Seeded Content Item' }),
  ).toBeVisible();
});

test('attaches an embedding config through the UI', async ({ page }) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  const id = await seedUserIntegration(db, userId, { name: 'Attach Host' });
  // Setup only: a config that will be selectable in the attach picker.
  // Created via the API so the backend's on-create validation (against the
  // fake LLM server) passes.
  await createConfigViaApi(page, 'embedding-config', { name: 'Attachable EC' });

  await page.goto(`/#/user-integration/${id}`);

  // The embedding-config attach UI lives under the "Search & Embeddings"
  // tab, which is not the default tab and whose content isn't mounted until
  // selected - switch to it before the attach controls exist in the DOM.
  await page.getByRole('tab', { name: 'Search & Embeddings' }).click();

  // With nothing attached yet the open button carries this label.
  await page.getByRole('button', { name: 'Attach Embedding Config' }).click();

  // Pick the config in the picker, then continue to the reindex warning.
  const picker = page.getByRole('dialog');
  await picker.getByRole('checkbox', { name: 'Select Attachable EC' }).click();
  await picker.getByRole('button', { name: /^Continue/ }).click();

  // Confirm past the reindex-warning AlertDialog.
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Attach' })
    .click();

  // Success: the attached-config branch now renders, which both exposes the
  // "Attach Another" button and lists the config by name.
  await expect(
    page.getByRole('button', { name: 'Attach Another' }),
  ).toBeVisible();
  await expect(page.getByText('Attachable EC')).toBeVisible();
});

test('detaches an embedding config through the UI', async ({ page }) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  const id = await seedUserIntegration(db, userId, { name: 'Detach Host' });
  const embeddingConfig = await createConfigViaApi(page, 'embedding-config', {
    name: 'Detachable EC',
  });
  await db.query(
    `INSERT INTO user_integration_embedding_config
       (user_id, user_integration_id, embedding_config_id) VALUES ($1, $2, $3)`,
    [userId, id, embeddingConfig.id],
  );

  await page.goto(`/#/user-integration/${id}`);
  await page.getByRole('tab', { name: 'Search & Embeddings' }).click();

  // Cancelling leaves it attached.
  await page.getByRole('button', { name: 'Detach Detachable EC' }).click();
  const confirm = page.getByRole('alertdialog');
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  // Exact: focus returns to the Detach button, whose tooltip also names it.
  await expect(page.getByText('Detachable EC', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Detach Detachable EC' }).click();
  await confirm.getByRole('button', { name: 'Detach' }).click();

  // Nothing attached any more: the empty state's button is back, and the row
  // is gone for the backend too.
  await expect(
    page.getByRole('button', { name: 'Attach Embedding Config' }),
  ).toBeVisible();
  const { rows } = await db.query(
    `SELECT id FROM user_integration_embedding_config
     WHERE user_integration_id = $1 AND deleted_at IS NULL`,
    [id],
  );
  expect(rows).toHaveLength(0);
});

// cMePj5Gj: the content sheet has a Close button in its footer that stays on
// screen while the body scrolls.
test('content sheet closes from its footer button', async ({ page }) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  const id = await seedUserIntegration(db, userId, {
    domain: 'ftp',
    name: 'Sheet Host',
  });
  await seedContent(db, userId, id, {
    domain: 'ftp',
    title: 'Long Notes',
    body: 'A very long line of notes\n'.repeat(200),
  });

  await page.goto(`/#/user-integration/${id}`);
  await page.getByRole('button', { name: 'View Content' }).click();
  const sheet = page.getByRole('dialog');
  const close = sheet
    .locator('[data-slot="sheet-footer"]')
    .getByRole('button', { name: 'Close' });
  await expect(close).toBeInViewport();

  await close.click();
  await expect(sheet).toBeHidden();
});

test('back and forward follow the Recent Content page', async ({ page }) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  await skipFirstRunTutorial(db, userId);
  const id = await seedUserIntegration(db, userId, { name: 'Content Host' });
  for (let n = 1; n <= 11; n++) {
    await seedContent(db, userId, id, { title: `Content Item ${n}` });
  }

  await page.goto(`/#/user-integration/${id}`);
  await expect(page.getByRole('heading', { name: /Content Item/ })).toHaveCount(
    10,
  );
  await expectBackAndForwardFollowPaging(page);
});
