import { test, expect } from '@playwright/test';

test('oauth-approve page renders', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await page.goto('/#/oauth-approve');

  await expect(page.locator('h1').first()).toBeVisible();
  expect(pageErrors, 'page errors on /#/oauth-approve').toEqual([]);
});
