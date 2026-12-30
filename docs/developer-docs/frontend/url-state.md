# URL State Standard

## Overview

How view state is stored in this Svelte application. The rule is simple: **the URL is the source of truth for what the user is looking at, and a reload must always bring them back to the exact same place.**

## Core Principle: The URL Is the Source of Truth for View State

**Standard:** Any state that affects what's rendered on the page must live in the URL, not only in component-local `$state`.

**Rule:** Reloading the page, or opening the same URL fresh in a new tab, must always reproduce the exact same view the user was looking at. There is never a situation where a reload changes what the user sees.

This includes:

- Search queries, filters, sort order, **pagination**
- Selected tabs or sections within a page
- **Open modals and dialogs**: if a modal is open, the URL must reflect that, and reloading must re-open it

**Why:** State that only lives in a Svelte `$state` variable is lost on reload, can't be linked to or bookmarked, and can't be shared with another user. A view that can't be reproduced from its URL isn't really addressable. It's a transient UI state that happens to be visible right now.

---

## Where State Lives: The Hash Querystring (After the Route)

This app uses hash-based routing (svelte-spa-router, see [`what-we-picked/why-hash-routing.md`](../what-we-picked/why-hash-routing.md)). The route path **and** its query parameters both live **after** the `#`, with the **route path first and the querystring after it**:

```
#/search-query?page=2
#/user-integration/abc123?page=3
#/search?searchQueryId=0193…&page=2
```

- The **route path** comes first (`/search-query`, `/user-integration/:id`).
- Its **query parameters** come after, in the hash's own querystring.

State must **not** go in the document's pre-hash query string (`/?page=2#/search-query`). That's a different, wrong location: it isn't tied to the route, and because the part of the URL before the `#` changes, it forces a full page reload on every navigation away from the page (see [`why-hash-routing.md`](../what-we-picked/why-hash-routing.md), Trello `pWV3oebq`).

### The Organization Is in Every Address

Every page runs in one organization, named by the `organizationId` parameter of the hash querystring (`#/search?organizationId=…&q=…`). `$lib/active-organization.ts` owns it:

- It's put into any address that lacks it as soon as the address changes, before the router sees it, so `push('/search')` and plain `/#/search` links stay in the organization without naming it.
- `authenticatedFetch` adds it to every backend call. Code that calls the backend without it (an `EventSource`, a URL the browser goes to) wraps the URL in `withActiveOrganization()`.
- Switching organization (the sidebar menu) reloads the page into the other one, at the top of the section, with no other state carried over. Back or forward across a switch reloads too.
- Pages never write `organizationId` themselves, and `updateRouteQuery` must never clear it.

> **Common mistake:** `new URLSearchParams(window.location.search)` reads the **pre-hash** query string, which is empty for hash routes. Read the **hash** querystring instead, through the helpers below.

---

## Use the `$lib/url` Helpers

`frontend/src/lib/url.ts` is the standard way to read and write hash-querystring state:

```typescript
import {
  followRouteQuery,
  getLiveRouteList,
  getLiveRouteParam,
  updateRouteQuery,
} from '$lib/url';

// READ: the current route's hash querystring, straight from the address
const page = getLiveRouteParam('page'); // '2' | null
const statuses = getLiveRouteList('inStatuses'); // ['completed', 'failed']

// WRITE (on a state change): merge into the hash querystring via
// history.pushState, no reload. A null/''/undefined value removes the param.
updateRouteQuery({ page: newPage > 1 ? newPage : null });

// FOLLOW: run a handler on back, forward and an edited address
$effect(() => followRouteQuery(handleRouteQueryChange));
```

`updateRouteQuery` preserves the current route path (so it works for parameterised routes like `#/user-integration/:id` too), clears any stray pre-hash query string, and keeps everything after the `#`.

Read with `getLiveRouteParam`, which reads `window.location.hash` itself. `getRouteParam` reads svelte-spa-router's `querystring` store instead, which only updates on a `hashchange` event. `history.pushState` (which `updateRouteQuery` uses) doesn't fire one, so after the page writes the URL that store is out of date.

---

## Restoring State on Load and Following the Address

A page reads its state from the address in two places, and both use the same code:

1. **On load**, in `onMount`, before anything else runs.
2. **Whenever the address changes without the page being opened again**: back, forward, or an address edited by hand.

The second is easy to miss. svelte-spa-router keeps the same page mounted when only the querystring changes, so `onMount` doesn't run again. Back and forward over an entry that `updateRouteQuery` pushed fire `popstate` but no `hashchange`. A page that only reads in `onMount` shows the wrong thing: the address goes back, but the page keeps showing what was clicked last.

So every page that writes the address also follows it with `followRouteQuery`. Put the reading in one function that sets state from the address and reports whether anything changed, call it from `onMount`, and call it again from `followRouteQuery`:

```typescript
/** Puts the address's view on screen. Returns false if it already was. */
function applyRouteState(): boolean {
  const pageNum = parseInt(getLiveRouteParam('page') ?? '', 10);
  const page = !isNaN(pageNum) && pageNum > 0 ? pageNum : 1;
  if (page === currentPage) {
    return false;
  }
  currentPage = page;
  return true;
}

onMount(() => {
  applyRouteState();
  fetchData();
});

// Back, forward and an edited address show what the address asks for
$effect(() =>
  followRouteQuery(() => {
    if (applyRouteState()) {
      fetchData();
    }
  }),
);
```

`followRouteQuery` only calls the handler while the address is still on the route the page was opened on, so a page that's about to be replaced never reacts to the next page's address. One change can fire both `popstate` and `hashchange`, which is why the handler must do nothing when the address asks for what's already on screen.

A missing parameter means the default, so the handler resets to it: back from `?page=2` to no `page` at all must show page 1.

References: `integration.svelte` and `user-integration.svelte` (page and search), `task.svelte` (filters, page and page size), `search-query.svelte` (filters plus an open detail sheet), and `NamedList.svelte` / `MemberList.svelte` (page plus an open modal). Each has a Playwright test that clicks, then goes back and forward (`frontend/test/util/history.ts` has a helper for paging).

---

## Pagination (Required on Every Paginated Page)

Every page with pagination must persist the current page in the URL. Page 1 is the default, so omit it (`#/route`, not `#/route?page=1`):

```typescript
function handlePageChange(newPage: number) {
  currentPage = newPage;
  updateRouteQuery({ page: newPage > 1 ? newPage : null });
  fetchData();
}
```

---

## Filters, Sort, and Search

Same mechanism: every filter, sort key, or search term that changes the result set goes in the hash querystring, so the exact view can be rebuilt from the URL alone. `task.svelte` is a good reference: it keeps `inStatuses`, `inUserIntegrationIds`, `perPage` and `page` in the URL.

**A filter's name in the address is the name of the backend query parameter it becomes**, following the backend's `inXs` / `ninXs` convention: `inStatuses`, `inSources`, `inUserIds`, `inUserIntegrationIds`, `organizationId`. The address, the API call and the backend DTO then all say the same thing, and nobody has to translate between them.

- A list is written comma-joined, `inStatuses=completed,failed`, and read with `getLiveRouteList`. (The API call repeats the parameter instead, `inStatuses=completed&inStatuses=failed`.)
- A filter whose default is "everything" leaves the parameter out. Where the page's default is narrower than "everything" (Tasks shows Active by default), "everything" lists every value, so a missing parameter can keep meaning the default.
- When a parameter is renamed, keep reading the old name too, so bookmarks and old links still work, and write only the new one. `task.svelte` still reads `filter=`, `search-query.svelte` `source=`, `user-integration.svelte` `users=` and `team.svelte` `organization=`.

`search.svelte` does this differently. A search is saved on the backend (`POST /v1/search-query`) with its query and every selection (embedding, RAG, rerank and citation configs, integration filters). The URL holds only that saved search's id plus the view on it, `#/search?searchQueryId=...&page=2&userIntegrationContentId=...`. `onMount` restores everything else from the saved search (`restoreSearch()`), and on back or forward to a different `searchQueryId` its `followRouteQuery` handler restores that search the same way. `writeSearchUrl()` builds this hash itself instead of calling `updateRouteQuery`, because it replaces the whole querystring each time.

---

## Modals Must Be URL-Driven

**Standard:** A modal's open/closed state, and which record it targets, must be stored in the hash querystring, not only a local boolean. Reloading while a modal is open must re-open it.

Panels already follow this (`search-query.svelte`'s `?id=` detail panel, `search.svelte`'s `?userIntegrationContentId=` sidebar). Dialogs don't yet: `integration.svelte`'s Add and Configure dialogs and `user-integration.svelte`'s delete dialog still use local state, and need to move to this pattern.

```typescript
function openAddDialog() {
  updateRouteQuery({ modal: 'add-integration' });
  modalParam = 'add-integration';
}

function closeDialog() {
  updateRouteQuery({ modal: null, modalId: null });
  modalParam = null;
}

function applyRouteModal() {
  modalParam = getLiveRouteParam('modal');
}

onMount(applyRouteModal);

// Back closes the modal, forward opens it again
$effect(() => followRouteQuery(applyRouteModal));
```

For a modal that targets a specific record (a delete confirmation, an edit dialog), include the id the same way: `updateRouteQuery({ modal: 'delete-integration', modalId: integration.id })`.

---

## What NOT to Do

- **Don't treat `$state` as the only source of truth.** It's lost on reload. Mirror the URL into `$state`, reading it in `onMount` and again from `followRouteQuery`.
- **Don't read the address only in `onMount`.** Back, forward and an edited address don't mount the page again, so a page that writes the address and doesn't follow it shows stale state.
- **Don't invent a filter name.** Use the backend's query parameter name (`inStatuses`, not `filter` or `status`).
- **Don't read or write `window.location.search` for route state.** That's the pre-hash query string and is empty for hash routes; use the `$lib/url` helpers.
- **Don't skip the URL update because an interaction "feels minor."** A modal, an expanded row, a selected tab and a sort column are exactly the kind of state that stops being addressable when one URL update is skipped. Apply this standard to every piece of view state, not only the obvious ones.

---

## Summary

- **The URL is the source of truth for view state, not `$state` alone.**
- **Reloading the page must never change what the user sees.**
- **State lives in the hash querystring, after the route** (`#/route?page=2`), never in the pre-hash query string.
- **Use `getLiveRouteParam` / `updateRouteQuery` / `followRouteQuery` from `$lib/url`.**
- **Restore state from the URL in `onMount`**, before anything else runs, **and again on back, forward and an edited address** with `followRouteQuery`.
- **Filter names in the address match the backend's** (`inXs` / `ninXs`).
- Applies to **pagination, filters, sort, search, tabs, and modals**.
