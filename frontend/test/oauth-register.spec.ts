import { test, expect } from '@playwright/test';

test('oauth-register page renders', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await page.goto('/#/oauth-register');

  await expect(page.locator('h1').first()).toBeVisible();
  expect(pageErrors, 'page errors on /#/oauth-register').toEqual([]);
});
