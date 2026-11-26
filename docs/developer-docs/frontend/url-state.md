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

## Where State Lives: the Hash Querystring (after the route)

This app uses hash-based routing (svelte-spa-router, see [`what-we-picked/why-hash-routing.md`](../what-we-picked/why-hash-routing.md)). The route path **and** its query parameters both live **after** the `#`, with the **route path first and the querystring after it**:

```
#/search-query?page=2
#/user-integration/abc123?page=3
#/search?searchQueryId=0193…&page=2
```

- The **route path** comes first (`/search-query`, `/user-integration/:id`).
- Its **query parameters** come after, in the hash's own querystring.

State must **not** go in the document's pre-hash query string (`/?page=2#/search-query`). That's a different, wrong location: it isn't tied to the route, and because the part of the URL before the `#` changes, it forces a full page reload on every navigation away from the page (see [`why-hash-routing.md`](../what-we-picked/why-hash-routing.md), Trello `pWV3oebq`).

> **Common mistake:** `new URLSearchParams(window.location.search)` reads the **pre-hash** query string, which is empty for hash routes. Read the **hash** querystring instead, through the helpers below.

---

## Use the `$lib/url` Helpers

`frontend/src/lib/url.ts` is the standard way to read and write hash-querystring state:

```typescript
import { getRouteParam, updateRouteQuery } from '$lib/url';

// READ (in onMount): the current route's hash querystring
const page = getRouteParam('page'); // '2' | null

// WRITE (on a state change): merge into the hash querystring via
// history.pushState, no reload. A null/''/undefined value removes the param.
updateRouteQuery({ page: newPage > 1 ? newPage : null });
```

`updateRouteQuery` preserves the current route path (so it works for parameterised routes like `#/user-integration/:id` too), clears any stray pre-hash query string, and keeps everything after the `#`.

`getRouteParam` reads svelte-spa-router's `querystring` store. That store only updates on a `hashchange` event, and `history.pushState` (which `updateRouteQuery` uses) doesn't fire one, so after the page writes the URL the store is out of date. Use `getRouteParam` when restoring state in `onMount`, not to read back a value the page wrote itself. `updateRouteQuery` reads `window.location.hash` directly for this reason.

---

## Restoring State on Load

Read the URL in `onMount`, before anything else runs, and use it to seed initial state:

```typescript
onMount(() => {
  const page = getRouteParam('page');
  if (page) {
    const pageNum = parseInt(page, 10);
    if (!isNaN(pageNum) && pageNum > 0) {
      currentPage = pageNum;
    }
  }
  fetchData();
});
```

---

## Pagination (required on every paginated page)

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

Same mechanism: every filter, sort key, or search term that changes the result set goes in the hash querystring, so the exact view can be rebuilt from the URL alone. `task.svelte` is a good reference: it keeps `filter`, `perPage`, `inUserIntegrationIds` and `page` in the URL.

`search.svelte` does this differently. A search is saved on the backend (`POST /v1/search-query`) with its query and every selection (embedding, RAG, rerank and citation configs, integration filters). The URL holds only that saved search's id plus the view on it, `#/search?searchQueryId=...&page=2&userIntegrationContentId=...`, and `onMount` restores everything else from the saved search (`restoreSearch()`). `writeSearchUrl()` builds this hash itself instead of calling `updateRouteQuery`, because it replaces the whole querystring each time.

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

onMount(() => {
  modalParam = getRouteParam('modal');
});
```

For a modal that targets a specific record (a delete confirmation, an edit dialog), include the id the same way: `updateRouteQuery({ modal: 'delete-integration', modalId: integration.id })`.

---

## What NOT to Do

- **Don't treat `$state` as the only source of truth.** It's lost on reload. Mirror the URL into `$state`, reading it in `onMount`.
- **Don't read or write `window.location.search` for route state.** That's the pre-hash query string and is empty for hash routes; use the `$lib/url` helpers.
- **Don't skip the URL update because an interaction "feels minor."** A modal, an expanded row, a selected tab and a sort column are exactly the kind of state that stops being addressable when one URL update is skipped. Apply this standard to every piece of view state, not only the obvious ones.

---

## Summary

- **The URL is the source of truth for view state, not `$state` alone.**
- **Reloading the page must never change what the user sees.**
- **State lives in the hash querystring, after the route** (`#/route?page=2`), never in the pre-hash query string.
- **Use `getRouteParam` / `updateRouteQuery` from `$lib/url`.**
- **Restore state from the URL in `onMount`**, before anything else runs.
- Applies to **pagination, filters, sort, search, tabs, and modals**.
