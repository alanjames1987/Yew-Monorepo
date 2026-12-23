import { test, expect } from '@playwright/test';
import type { Client } from 'pg';

import { createDbClient, clearDatabase, getUserId } from './util/database';
import { seedAndLogin, userMock } from './util/user.mock';
import { seedUserIntegration, skipFirstRunTutorial } from './util/seed';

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

async function seedTask(
  userId: string,
  userIntegrationId: string,
  taskType: string,
  status: string,
): Promise<void> {
  await db.query(
    `INSERT INTO user_integration_content_task
       (user_id, user_integration_id, integration_domain, task_type, status)
     VALUES ($1, $2, 'crawler', $3, $4)`,
    [userId, userIntegrationId, taskType, status],
  );
}

// JdxZUjj2: the filter is kept in the address as the backend's inStatuses,
// and back and forward follow it
test('back and forward follow the status filter', async ({ page }) => {
  await seedAndLogin(db, page);
  const userId = await getUserId(db, userMock.email);
  await skipFirstRunTutorial(db, userId);
  const id = await seedUserIntegration(db, userId);
  await seedTask(userId, id, 'queuedTask', 'queued');
  await seedTask(userId, id, 'finishedTask', 'completed');

  const active = page.getByRole('button', { name: 'Active' });
  const history = page.getByRole('button', { name: 'History' });
  const queued = page.getByRole('cell', { name: 'queuedTask' });
  const finished = page.getByRole('cell', { name: 'finishedTask' });

  await page.goto('/#/task');
  await expect(queued).toBeVisible();
  await expect(finished).toBeHidden();

  await history.click();
  await expect(finished).toBeVisible();
  await expect(queued).toBeHidden();
  await expect(page).toHaveURL(/inStatuses=completed%2Cfailed%2Cstalled/);

  await page.goBack();
  await expect(active).toHaveAttribute('aria-pressed', 'true');
  await expect(queued).toBeVisible();
  await expect(finished).toBeHidden();

  await page.goForward();
  await expect(history).toHaveAttribute('aria-pressed', 'true');
  await expect(finished).toBeVisible();
});

test('an old ?filter= link still opens that filter', async ({ page }) => {
  await seedAndLogin(db, page);
  await skipFirstRunTutorial(db, await getUserId(db, userMock.email));

  await page.goto('/#/task?filter=history');
  await expect(page.getByRole('button', { name: 'History' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
