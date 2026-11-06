# URL State Standard

## Overview

This document defines the standard for how view state is stored in this Svelte application.

## Core Principle: The URL Is the Source of Truth for View State

**Standard:** Any state that affects what's rendered on the page must live in the URL (path segments or query parameters), not only in component-local state.

**Rule:** Reloading the page, or opening the same URL fresh in a new tab, must always reproduce the exact same view the user was looking at. There is never a situation where a reload changes what the user sees.

This includes:

- Search queries, filters, sort order, pagination
- Selected tabs or sections within a page
- **Open modals and dialogs** - if a modal is open, the URL must reflect that, and reloading must re-open it

**Why:** State that only lives in a Svelte `$state` variable is lost on reload, can't be linked to or bookmarked, and can't be shared with another user. A view that can't be reproduced from its URL isn't really addressable, it's a transient UI state that happens to be visible right now.

---

## Path Segments vs. Query Parameters

Use path segments for resource identity, query parameters for everything else.

```typescript
// Resource identity - a specific integration
'/user-integration/:id'

// Everything else - filters, pagination, modal state
'/search?q=meeting+notes&skip=10&inEngines=elasticsearch'
```

---

## Query Parameters Must Come Before the Hash

This app uses hash-based routing (see `what-we-picked/why-hash-routing.md`). The native `URLSearchParams` API only reads query parameters that appear **before** the `#`, not after it. `?q=x#/search` works. `/#/search?q=x` does not.

`search.svelte`'s `performSearch()` already does this correctly and is the reference implementation:

```typescript
const url = new URL(window.location.href);
url.searchParams.set('q', searchQuery);
url.searchParams.set('inEngines', searchEngine);

if (currentPage > 1) {
  url.searchParams.set('page', currentPage.toString());
} else {
  url.searchParams.delete('page');
}

window.history.pushState({}, '', url);
```

Every new page or feature that stores state in query parameters should follow this exact pattern.

---

## Restoring State on Load

Read the URL in `onMount`, before anything else runs, and use it to set initial state. This is already the standard pattern for initial data loading (see `event-handling.md`), extended here to cover every piece of view state, not just search queries.

```typescript
onMount(() => {
  const urlParams = new URLSearchParams(window.location.search);
  const query = urlParams.get('q') || '';
  const page = urlParams.get('page');
  const engine = urlParams.get('inEngines');

  if (engine === 'postgres' || engine === 'elasticsearch') {
    searchEngine = engine;
  }

  if (query) {
    searchInput = query;
    searchQuery = query;
    hasSearched = true;

    if (page) {
      const pageNum = parseInt(page, 10);
      if (!isNaN(pageNum) && pageNum > 0) {
        currentPage = pageNum;
      }
    }

    performSearch();
  }
});
```

---

## Modals Must Be URL-Driven

**Standard:** A modal's open/closed state, and which record it targets, must be stored in a query parameter, not only in a local boolean.

**Bad:**

```typescript
let isModalOpen = $state(false);
let integrationToDelete = $state<Integration | null>(null);

function handleAddClick() {
  isModalOpen = true;
}
```

A reload while this modal is open silently closes it. The user loses their place.

**Good:**

```typescript
let modalParam = $state<string | null>(null);

function handleAddClick() {
  const url = new URL(window.location.href);
  url.searchParams.set('modal', 'add-integration');
  window.history.pushState({}, '', url);
  modalParam = 'add-integration';
}

function handleModalCancel() {
  const url = new URL(window.location.href);
  url.searchParams.delete('modal');
  window.history.pushState({}, '', url);
  modalParam = null;
}

onMount(() => {
  modalParam = new URLSearchParams(window.location.search).get('modal');
});
```

For a modal that targets a specific record (a delete confirmation, an edit dialog), include the id the same way:

```typescript
url.searchParams.set('modal', 'delete-integration');
url.searchParams.set('modalId', integration.id);
```

---

## What NOT to Do

### Don't Treat `$state` as the Only Source of Truth

```typescript
// Bad - lost on reload
let currentPage = $state(1);

// Good - read from the URL, `$state` mirrors it
let currentPage = $state(1);
onMount(() => {
  const page = new URLSearchParams(window.location.search).get('page');
  if (page) {
    currentPage = parseInt(page, 10);
  }
});
```

### Don't Skip the URL Update Because It's a Minor Interaction

A modal, an expanded row, a selected tab, a sort column, these all feel small in the moment. They're exactly the kind of state that quietly stops being addressable if the URL update gets skipped "just this once." Apply this standard the same way to every piece of view state, not only to the ones that already look like they need it (search, pagination).

---

## Summary

- **The URL is the source of truth for view state, not `$state` alone**
- **Reloading the page must never change what the user sees**
- **This includes modals** - open state and target record both go in the URL
- **Path segments for resource identity, query parameters for everything else**
- **Query parameters go before the `#`**, matching `search.svelte`'s `performSearch()`
- **Restore state from the URL in `onMount`**, before anything else runs
