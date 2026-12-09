import { expect, type Page } from '@playwright/test';

// Assert a guarded route renders: it stays on the route (not bounced to
// /login, which would mean the auth guard failed or the page crashed), the
// authenticated sidebar shell mounted, and nothing threw. `pageErrors` must
// be collected from a page.on('pageerror', ...) set up before navigation.
export async function expectGuardedRouteRendered(
  page: Page,
  hashRoute: string,
  pageErrors: string[],
): Promise<void> {
  await page.goto(`/#/${hashRoute}`);
  await expect(page).toHaveURL(new RegExp(`#/${hashRoute}(\\?|$)`));
  // Sidebar's Search link only renders inside the authenticated app shell.
  await expect(
    page.locator('a[data-sidebar="menu-button"][href="/#/search"]'),
  ).toBeVisible();
  expect(pageErrors, `page errors on /#/${hashRoute}`).toEqual([]);
}
