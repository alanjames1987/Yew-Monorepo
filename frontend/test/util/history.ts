import { expect, type Page } from '@playwright/test';

// Back and forward over a page change the page itself wrote to the address
// with pushState (Trello JdxZUjj2). Clicks Next, then checks that back shows
// the first page again and forward the second. Needs more than one page of
// items already listed.
export async function expectBackAndForwardFollowPaging(
  page: Page,
): Promise<void> {
  const list = page.locator('main');
  const next = page.getByRole('button', { name: 'Go to next page' }).first();
  await expect(next).toBeEnabled();
  // Every request for the first page has finished
  await page.waitForLoadState('networkidle');
  const firstPage = await list.innerText();

  await next.click();
  await expect.poll(() => list.innerText()).not.toBe(firstPage);
  await page.waitForLoadState('networkidle');
  const secondPage = await list.innerText();

  await page.goBack();
  await expect.poll(() => list.innerText()).toBe(firstPage);
  await page.goForward();
  await expect.poll(() => list.innerText()).toBe(secondPage);
}
