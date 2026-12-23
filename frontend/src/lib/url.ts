import { get } from 'svelte/store';
import { querystring } from 'svelte-spa-router';

// URL state helpers for this hash-router SPA.
//
// Route state (pagination, filters, search terms) always lives in the
// CURRENT route's hash querystring - AFTER the hash - e.g.
// #/search-query?page=2, never in the document's pre-hash query string
// (/?page=2#/search-query). A page reload should always restore the same
// view, so anything that changes what the user sees should be written here.
// See docs: developer-docs/frontend/url-state.md.

/**
 * Read a query parameter from the current route's hash querystring
 * (e.g. the "2" in #/search-query?page=2). Returns null if absent.
 */
export function getRouteParam(name: string): string | null {
  return new URLSearchParams(get(querystring) ?? '').get(name);
}

/**
 * Merge `updates` into the current route's hash querystring and update the
 * URL in place via history.pushState (no reload). A null/undefined/'' value
 * removes that param.
 *
 * Preserves the hash route path (so it works for parameterised routes like
 * #/user-integration/:id too) and clears any stray pre-hash query string, so
 * state always lives after the hash.
 */
export function updateRouteQuery(
  updates: Record<string, string | number | null | undefined>,
): void {
  // Read the live hash, not svelte-spa-router's $querystring: that store only
  // updates on hashchange, and pushState (this function, performSearch) never
  // fires one - so after the first update it is stale and merging into it
  // would silently drop params written since.
  const hash = window.location.hash;
  const queryIndex = hash.indexOf('?');
  const params = new URLSearchParams(
    queryIndex === -1 ? '' : hash.slice(queryIndex + 1),
  );
  for (const [key, value] of Object.entries(updates)) {
    if (value === null || value === undefined || value === '') {
      params.delete(key);
    } else {
      params.set(key, String(value));
    }
  }

  const path = window.location.hash.replace(/^#/, '').split('?')[0] || '/';
  const qs = params.toString();

  const url = new URL(window.location.href);
  url.search = '';
  url.hash = qs ? `${path}?${qs}` : path;
  window.history.pushState({}, '', url);
}

/**
 * Read a query parameter from the live hash querystring. Unlike
 * getRouteParam, this is current even after updateRouteQuery's pushState,
 * which doesn't update svelte-spa-router's $querystring store.
 */
export function getLiveRouteParam(name: string): string | null {
  const hash = window.location.hash;
  const queryIndex = hash.indexOf('?');
  return new URLSearchParams(
    queryIndex === -1 ? '' : hash.slice(queryIndex + 1),
  ).get(name);
}

/**
 * Call `handler` whenever the address changes without the page component
 * being mounted again: an edited address, back or forward. svelte-spa-router
 * keeps the same component when only the querystring changes, so a page that
 * reads its state from the address only in onMount would miss these.
 * Listens to both hashchange (an edited address) and popstate (back and
 * forward over entries updateRouteQuery pushed, which fire no hashchange).
 * A change can fire both, so the handler should ignore a state it already
 * shows. Returns a function that stops listening.
 */
export function onRouteQueryChange(handler: () => void): () => void {
  window.addEventListener('hashchange', handler);
  window.addEventListener('popstate', handler);
  return () => {
    window.removeEventListener('hashchange', handler);
    window.removeEventListener('popstate', handler);
  };
}

/**
 * The current route's path, without its querystring: "/task" for
 * #/task?page=2, "/team/abc" for #/team/abc?tab=integrations.
 */
export function currentRoutePath(): string {
  return window.location.hash.replace(/^#/, '').split('?')[0] || '/';
}

/**
 * Read a list parameter from the live hash querystring. Lists are written
 * comma-joined (inStatuses=completed,failed), so this splits them. Returns
 * an empty array if absent.
 */
export function getLiveRouteList(name: string): string[] {
  return (getLiveRouteParam(name) ?? '').split(',').filter(Boolean);
}

/**
 * onRouteQueryChange for the page that calls it: `handler` runs only while
 * the address is still on the route it was called on, so a page that is
 * about to be swapped for another one never reacts to that page's address.
 * Call it once the page has read its first state, usually from an $effect.
 * The handler should read the address with getLiveRouteParam and do nothing
 * if it already shows that state. Returns a function that stops listening.
 */
export function followRouteQuery(handler: () => void): () => void {
  const path = currentRoutePath();
  return onRouteQueryChange(() => {
    if (currentRoutePath() === path) {
      handler();
    }
  });
}
