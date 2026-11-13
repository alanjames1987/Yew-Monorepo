import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase } from './util/database';
import { seedAndLogin } from './util/user.mock';
import { createConfigViaApi } from './util/seed';
import { expectGuardedRouteRendered } from './util/render';
import { FAKE_LLM_MODEL, FAKE_LLM_BASE_URL, FAKE_LLM_API_KEY } from './util/fake-llm-server';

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

test('embedding-config page renders', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await seedAndLogin(db, page);
  await expectGuardedRouteRendered(page, 'embedding-config', pageErrors);
});

test('creates an embedding config through the UI', async ({ page }) => {
  await seedAndLogin(db, page);
  await page.goto('/#/embedding-config');

  // Point the provider at the fake OpenAI server (globalSetup); its
  // /v1/embeddings route lets the backend's embedQuery validation + index
  // provisioning succeed without a real key. Chunk size/overlap keep their
  // form defaults.
  await page.getByRole('button', { name: 'New Config' }).click();
  await page.locator('#ec-name').fill('E2E embedding');
  await page.locator('#ec-provider').click();
  await page.getByRole('option', { name: 'openai' }).click();
  await page.locator('#ec-model').fill(FAKE_LLM_MODEL);
  await page.locator('#ec-base-url').fill(FAKE_LLM_BASE_URL);
  await page.locator('#ec-api-key').fill(FAKE_LLM_API_KEY);
  await page.getByRole('button', { name: 'Create' }).click();

  await expect(page.getByText('E2E embedding')).toBeVisible();
});

test('renames an embedding config through the UI', async ({ page }) => {
  await seedAndLogin(db, page);
  await createConfigViaApi(page, 'embedding-config', { name: 'Seed embedding' });
  await page.goto('/#/embedding-config');

  // Embedding update is an inline rename (name-only, no re-validation).
  await expect(page.getByText('Seed embedding')).toBeVisible();
  await page.getByRole('button', { name: 'Rename' }).click();

  // The card swaps the title for an inline text input.
  const nameInput = page.getByRole('textbox');
  await nameInput.fill('Edited embedding');
  await page.getByRole('button', { name: 'Save name' }).click();

  await expect(page.getByText('Edited embedding')).toBeVisible();
  await expect(page.getByText('Seed embedding')).toBeHidden();
});

test('deletes an embedding config through the UI', async ({ page }) => {
  await seedAndLogin(db, page);
  await createConfigViaApi(page, 'embedding-config', {
    name: 'Delete me embedding',
  });
  await page.goto('/#/embedding-config');

  // Scope to the card title - the delete AlertDialog's description also
  // contains the config name, and an ambiguous (2-match) locator throws a
  // strict-mode error instead of retrying while the async delete is in
  // flight.
  const cardTitle = page.locator('[data-slot="card-title"]', {
    hasText: 'Delete me embedding',
  });
  await expect(cardTitle).toBeVisible();

  // Delete from the card, then confirm in the AlertDialog.
  await page.getByRole('button', { name: 'Delete' }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete' })
    .click();

  await expect(page.getByRole('alertdialog')).toBeHidden();
  await expect(cardTitle).toBeHidden();
});
