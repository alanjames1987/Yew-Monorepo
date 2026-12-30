import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { BACKEND_URL, createDbClient, clearDatabase } from './util/database';
import { seedAndLogin } from './util/user.mock';
import { createConfigViaApi } from './util/seed';
import { expectGuardedRouteRendered } from './util/render';
import {
  FAKE_LLM_MODEL,
  FAKE_LLM_BASE_URL,
  FAKE_LLM_API_KEY,
} from './util/fake-llm-server';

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

test('rag-config page renders', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await seedAndLogin(db, page);
  await expectGuardedRouteRendered(page, 'rag-config', pageErrors);
});

test('creates a rag config through the UI', async ({ page }) => {
  await seedAndLogin(db, page);
  await page.goto('/#/rag-config');

  // Point the provider at the fake OpenAI server (globalSetup) so the
  // backend's on-create validation call succeeds without a real key.
  await page.getByRole('button', { name: 'New Config' }).click();
  // In one organization there's nothing to pick: it goes in that one
  await expect(page.locator('#cm-name')).toBeVisible();
  await expect(page.getByTestId('config-organization-select')).toHaveCount(0);
  await page.locator('#cm-name').fill('E2E rag');
  await page.locator('#cm-provider').click();
  await page.getByRole('option', { name: 'openai' }).click();
  await page.locator('#cm-model').fill(FAKE_LLM_MODEL);
  await page.locator('#cm-base-url').fill(FAKE_LLM_BASE_URL);
  await page.locator('#cm-api-key').fill(FAKE_LLM_API_KEY);
  await page.getByRole('button', { name: 'Create' }).click();

  await expect(page.getByText('E2E rag')).toBeVisible();
  await expect(page.getByTestId('config-organization-name')).toHaveCount(0);
});

test('creates a rag config in the organization the sidebar switches to', async ({
  page,
}) => {
  await seedAndLogin(db, page);
  const res = await page.request.post(`${BACKEND_URL}/v1/organization`, {
    data: { name: 'Acme' },
  });
  expect(res.status(), await res.text()).toBe(201);
  const acme = (await res.json()).result;
  await page.goto('/#/rag-config');

  // Everything is in one organization at a time (Trello ejNdM3Ei): the
  // default one to start with, then whichever the sidebar switches to
  const switcher = page.getByTestId('organization-switcher');
  await expect(switcher).toHaveText('Default');
  await switcher.click();
  await page.getByRole('option', { name: 'Acme' }).click();
  await expect(page).toHaveURL(new RegExp(`organizationId=${acme.id}`));
  await expect(switcher).toHaveText('Acme');

  // No organization to pick on the form: it goes in the one you're in
  await page.getByRole('button', { name: 'New Config' }).click();
  await expect(page.getByTestId('config-organization-select')).toHaveCount(0);
  await page.locator('#cm-name').fill('Acme rag');
  await page.locator('#cm-provider').click();
  await page.getByRole('option', { name: 'openai' }).click();
  await page.locator('#cm-model').fill(FAKE_LLM_MODEL);
  await page.locator('#cm-base-url').fill(FAKE_LLM_BASE_URL);
  await page.locator('#cm-api-key').fill(FAKE_LLM_API_KEY);
  await page.getByRole('button', { name: 'Create' }).click();

  await expect(page.getByText('Acme rag')).toBeVisible();
  const { rows } = await db.query(
    `SELECT organization_id FROM rag_config WHERE name = 'Acme rag'`,
  );
  expect(rows).toEqual([{ organization_id: acme.id }]);

  // Back in Default it isn't there
  await switcher.click();
  await page.getByRole('option', { name: 'Default' }).click();
  await expect(switcher).toHaveText('Default');
  await expect(page.getByRole('button', { name: 'New Config' })).toBeVisible();
  await expect(page.getByText('Acme rag')).toHaveCount(0);
});

test('updates a rag config through the UI', async ({ page }) => {
  await seedAndLogin(db, page);
  await createConfigViaApi(page, 'rag-config', { name: 'Seed rag' });
  await page.goto('/#/rag-config');

  // Open the edit dialog from the seeded card.
  await expect(page.getByText('Seed rag')).toBeVisible();
  await page.getByRole('button', { name: 'Edit' }).click();

  // Rename it. Editing blanks the api-key field and the PATCH re-validates
  // against the provider, so re-enter the key. Model/base-url prefill from
  // the seeded config and must stay pointing at the fake server.
  await page.locator('#cm-name').fill('Edited rag');
  await page.locator('#cm-api-key').fill(FAKE_LLM_API_KEY);
  await page.getByRole('button', { name: 'Save' }).click();

  // The dialog closes and the card reflects the new name.
  await expect(page.getByRole('button', { name: 'Save' })).toBeHidden();
  await expect(page.getByText('Edited rag')).toBeVisible();
  await expect(page.getByText('Seed rag')).toBeHidden();
});

test('deletes a rag config through the UI', async ({ page }) => {
  await seedAndLogin(db, page);
  await createConfigViaApi(page, 'rag-config', { name: 'Delete me rag' });
  await page.goto('/#/rag-config');

  // Scope to the card title - the delete AlertDialog's description also
  // contains the name, so an ambiguous getByText throws strict-mode mid-delete.
  const cardTitle = page.locator('[data-slot="card-title"]', {
    hasText: 'Delete me rag',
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
