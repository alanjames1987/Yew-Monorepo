import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase } from './util/database';
import { seedAndLogin } from './util/user.mock';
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

test('agent-config page renders', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await seedAndLogin(db, page);
  await expectGuardedRouteRendered(page, 'agent-config', pageErrors);
});

test('creates an agent config through the UI', async ({ page }) => {
  await seedAndLogin(db, page);
  await page.goto('/#/agent-config');

  // Open the create dialog and fill it, pointing the provider at the fake
  // OpenAI server (globalSetup) so the backend's on-create validation call
  // succeeds without a real provider/key.
  await page.getByRole('button', { name: 'New Config' }).click();
  await page.locator('#cm-name').fill('E2E agent');
  await page.locator('#cm-provider').click();
  await page.getByRole('option', { name: 'openai' }).click();
  await page.locator('#cm-model').fill(FAKE_LLM_MODEL);
  await page.locator('#cm-base-url').fill(FAKE_LLM_BASE_URL);
  await page.locator('#cm-api-key').fill(FAKE_LLM_API_KEY);
  await page.getByRole('button', { name: 'Create' }).click();

  // On success the dialog closes and the new config appears in the list.
  await expect(page.getByText('E2E agent')).toBeVisible();
});
