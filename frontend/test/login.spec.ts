import { test, expect } from '@playwright/test';

// First frontend test (Trello ioOIGM1v): the login page renders. /#/login
// is an auth-free route (see App.svelte's isAuthFreePage), so it renders
// without a backend - no API stack needed for this one.
test('login page renders its form', async ({ page }) => {
  await page.goto('/#/login');

  await expect(
    page.getByRole('heading', { name: 'Log In' }),
  ).toBeVisible();

  await expect(page.locator('input[type="email"]')).toBeVisible();
  await expect(page.locator('input[type="password"]')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Log In' }),
  ).toBeVisible();
});
