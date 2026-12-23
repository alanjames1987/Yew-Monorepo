import { test } from '@playwright/test';
import type { Client } from 'pg';

import { BACKEND_URL, createDbClient, clearDatabase } from './util/database';
import { seedAndLogin } from './util/user.mock';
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

// JdxZUjj2: back and forward follow the page, which the page writes to the
// address with pushState
test('back and forward follow the page', async ({ page }) => {
  await seedAndLogin(db, page);
  for (let n = 1; n <= 11; n++) {
    const res = await page.request.post(`${BACKEND_URL}/v1/api-key`, {
      data: { name: `Key ${n}` },
    });
    if (!res.ok()) {
      throw new Error(`create api key failed: ${await res.text()}`);
    }
  }

  await page.goto('/#/api-key');
  await expectBackAndForwardFollowPaging(page);
});
