import { config } from '$lib/config';

// Every request runs in one organization (Trello ejNdM3Ei). The one this
// tab is in lives in the address, as the `organizationId` parameter of the
// hash route (#/search?organizationId=...&q=...), and is sent with every API
// call. Keeping it in the address rather than the session means two tabs
// can be in two organizations without one switching the other.
//
// The last one used is remembered in this browser, only to pick where to
// land when an address names none.

const PARAMETER = 'organizationId';
const LAST_USED_KEY = 'canknowpy.lastOrganizationId';

// The organization this tab last showed, so navigating to an address that
// names none (a link, push('/search')) stays in it
let current: string | null = null;

function hashParams(hash: string): URLSearchParams {
  const queryIndex = hash.indexOf('?');
  return new URLSearchParams(
    queryIndex === -1 ? '' : hash.slice(queryIndex + 1),
  );
}

function rememberLastUsed(organizationId: string): void {
  try {
    localStorage.setItem(LAST_USED_KEY, organizationId);
  } catch {
    // Private browsing and the like: only the landing choice is lost
  }
}

function lastUsed(): string | null {
  try {
    return localStorage.getItem(LAST_USED_KEY);
  } catch {
    return null;
  }
}

/** The organization this tab is in, from the address; null if none yet. */
export function activeOrganizationId(): string | null {
  return hashParams(window.location.hash).get(PARAMETER) ?? current;
}

/**
 * A hash route (like "/search?q=x" or "/user-integration/abc") in the
 * organization this tab is in.
 */
export function inActiveOrganization(route: string): string {
  const organizationId = activeOrganizationId();
  if (!organizationId) {
    return route;
  }
  const [path, query = ''] = route.split('?');
  const params = new URLSearchParams(query);
  if (!params.has(PARAMETER)) {
    params.set(PARAMETER, organizationId);
  }
  return `${path}?${params.toString()}`;
}

/**
 * A backend URL with the organization this tab is in, for every API call,
 * and for the backend addresses the browser goes to itself (starting an
 * integration's OAuth, event streams).
 */
export function withActiveOrganization(url: string): string {
  const organizationId = activeOrganizationId();
  if (!organizationId || !url.startsWith(config.BACKEND_URL)) {
    return url;
  }
  const parsed = new URL(url, window.location.href);
  if (!parsed.searchParams.has(PARAMETER)) {
    parsed.searchParams.set(PARAMETER, organizationId);
  }
  return parsed.toString();
}

// Puts the organization into an address that has none, in place (no new
// history entry), and keeps track of the one shown
function keepOrganizationInAddress(): void {
  const hash = window.location.hash || '#/';
  const params = hashParams(hash);
  const named = params.get(PARAMETER);
  if (named) {
    // Back or forward over a switch, or an edited address: what's loaded
    // (permissions, lists) is the other organization's, so load it again
    const switched = current !== null && named !== current;
    current = named;
    rememberLastUsed(named);
    if (switched) {
      window.location.reload();
    }
    return;
  }
  if (!current) {
    return;
  }
  const path = hash.replace(/^#/, '').split('?')[0] || '/';
  // Pages that come before there is an organization to be in
  if (
    ['/login', '/bootstrap', '/sign-up'].includes(path) ||
    path.startsWith('/invite/')
  ) {
    return;
  }
  params.set(PARAMETER, current);
  const url = new URL(window.location.href);
  url.hash = `${path}?${params.toString()}`;
  window.history.replaceState(window.history.state, '', url);
}

/**
 * Keeps the organization in the address as the person moves around. Called
 * once, before the router starts, so its hashchange listener runs first and
 * the router (and every page) only ever sees addresses that name it.
 */
export function followActiveOrganization(): void {
  window.addEventListener('hashchange', keepOrganizationInAddress);
  window.addEventListener('popstate', keepOrganizationInAddress);
  keepOrganizationInAddress();
}

export interface OrganizationChoice {
  id: string;
  name: string;
  isDefault: boolean;
}

/**
 * Picks the organization to be in when the address names none: the last one
 * used in this browser if the person is still in it, else the default one,
 * else the first. Puts it in the address. Returns null for someone in no
 * organization.
 */
export function chooseOrganization(
  organizations: OrganizationChoice[],
): string | null {
  const named = activeOrganizationId();
  if (named && organizations.some((o) => o.id === named)) {
    current = named;
    rememberLastUsed(named);
    return named;
  }
  // The address named one they aren't in (a shared link): say so once
  if (named && organizations.length > 0) {
    refused = named;
  }
  const remembered = lastUsed();
  const chosen =
    organizations.find((o) => o.id === remembered) ??
    organizations.find((o) => o.isDefault) ??
    organizations[0];
  if (!chosen) {
    return null;
  }
  current = chosen.id;
  rememberLastUsed(chosen.id);
  const hash = window.location.hash || '#/';
  const params = hashParams(hash);
  params.set(PARAMETER, chosen.id);
  const path = hash.replace(/^#/, '').split('?')[0] || '/';
  const url = new URL(window.location.href);
  url.hash = `${path}?${params.toString()}`;
  window.history.replaceState(window.history.state, '', url);
  return chosen.id;
}

// Goes to a route in another organization with a full page load, so
// nothing loaded for the old one (permissions, lists, picks) carries over
// With `addToHistory`, Back returns to the organization before
function reloadInto(
  route: string,
  organizationId: string,
  addToHistory = false,
): void {
  current = organizationId;
  rememberLastUsed(organizationId);
  const [path, query = ''] = route.split('?');
  const params = new URLSearchParams(query);
  params.set(PARAMETER, organizationId);
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = `${path}?${params.toString()}`;
  if (addToHistory) {
    window.history.pushState({}, '', url);
  } else {
    window.history.replaceState(window.history.state, '', url);
  }
  window.location.reload();
}

/**
 * Switches this tab to another organization: the same page, with nothing
 * of the old organization's state (page number, filters, selected items),
 * loaded fresh.
 */
export function switchOrganization(organizationId: string): void {
  const path = window.location.hash.replace(/^#/, '').split('?')[0] || '/';
  // A page about one record of the old organization has nothing to show
  const top = `/${path.split('/').filter(Boolean)[0] ?? ''}`;
  reloadInto(top === '/' ? '/search' : top, organizationId, true);
}

/**
 * For a page about one organization (#/organization/:id): makes sure the tab
 * is in that organization, since its members, teams and invitations are
 * read in the organization the request runs in. Returns false when the page
 * is about to reload into it.
 */
// Into an organization the person has only just joined or created (signing
// up, accepting an invitation): a full load, so memberships, permissions
// and the signed-in user are all read again
export function openOrganization(
  organizationId: string,
  route: string = '/search',
): void {
  reloadInto(route, organizationId, true);
}

export async function enterOrganization(
  organizationId: string,
): Promise<boolean> {
  if (activeOrganizationId() === organizationId) {
    return true;
  }
  // One they aren't in: stay put, and the page reads it as not found
  const organizations = await loadMemberships();
  if (!organizations.some((o) => o.id === organizationId)) {
    return true;
  }
  const route = window.location.hash.replace(/^#/, '') || '/';
  reloadInto(route, organizationId);
  return false;
}

// An organization the address named that the person isn't in, replaced by
// one they are in, until the page has said so
let refused: string | null = null;

// The organizations someone belongs to, loaded once per page load
let memberships: Promise<OrganizationChoice[]> | null = null;

/** The organizations the signed-in person belongs to. */
export function loadMemberships(): Promise<OrganizationChoice[]> {
  memberships ??= (async () => {
    let loaded: OrganizationChoice[] = [];
    try {
      const response = await fetch(
        `${config.BACKEND_URL}/v1/organization?limit=100`,
        { credentials: 'include' },
      );
      if (response.ok) {
        loaded = ((await response.json()).results ??
          []) as OrganizationChoice[];
      }
    } catch {
      // Treated as none, and asked again next time
    }
    // None yet (signed out, or first-time setup still making the first
    // organization): ask again next time rather than remember that
    if (loaded.length === 0) {
      memberships = null;
    }
    return loaded;
  })();
  return memberships;
}

/**
 * Makes sure the address names an organization the person is in, before a
 * signed-in page loads anything. Returns 'not-a-member' when the address
 * named one they aren't in (a shared link), after moving them to one they
 * are in, so the page can say so.
 */
export async function ensureActiveOrganization(): Promise<
  'ok' | 'not-a-member' | 'none'
> {
  const organizations = await loadMemberships();
  const chosen = chooseOrganization(organizations);
  if (!chosen) {
    return 'none';
  }
  const wasRefused = refused !== null;
  refused = null;
  return wasRefused ? 'not-a-member' : 'ok';
}
