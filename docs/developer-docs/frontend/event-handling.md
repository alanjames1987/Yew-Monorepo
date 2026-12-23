# Event Handling Standards

## Overview

This document defines the standard approach for handling user interactions and events in this Svelte application.

## Core Principle: Event-Driven Architecture

**Standard:** Use **explicit event handlers** over reactive effects (`$effect`) for user interactions.

**Why:**
- ✅ Clear, predictable flow
- ✅ Easier to debug
- ✅ Better control over when logic runs
- ✅ Avoids reactive loops and race conditions

---

## Event Handler Naming Convention

**Standard:** Use the `handleX` naming pattern for all event handlers.

### Common Patterns

| Pattern | Use Case | Example |
|---------|----------|---------|
| `handleXClick` | Click events | `handleSearchClick()` |
| `handleXSubmit` | Form submissions | `handleModalSubmit()` |
| `handleXCancel` | Cancel/close actions | `handleModalCancel()` |
| `handleXKeydown` | Keyboard events | `handleSearchKeydown()` |

**Example:**
```typescript
function handleSearchClick() {
  if (!searchInput.trim()) {
    return;
  }

  searchQuery = searchInput;
  currentPage = 1;
  startNewSearch();
}

function handleSearchKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter') {
    handleSearchClick();
  }
}
```

---

## Event-Driven vs Reactive Patterns

### Use Event Handlers For:

✅ **User interactions** - Buttons, forms, keyboard input
```typescript
function handleSearchClick() {
  searchQuery = searchInput;
  startNewSearch();
}
```

### Use $effect Only For:

✅ **Side effects** - Browser APIs, event listeners, cleanup
```typescript
// From search.svelte: reset to a fresh search when the user navigates
// back to #/search with no query parameters
$effect(() => {
  const handleHashChange = () => {
    const hash = window.location.hash;
    const queryIndex = hash.indexOf('?');
    const query = queryIndex === -1 ? '' : hash.slice(queryIndex + 1);
    // ... resetToNewSearch() when the route is /search and query is empty
  };

  window.addEventListener('hashchange', handleHashChange);
  return () => window.removeEventListener('hashchange', handleHashChange);
});
```

### Never Use $effect For:

**User interaction logic** - Use handlers instead
```typescript
// Bad - Creates reactive loops
$effect(() => {
  if (searchInput) {
    startNewSearch();
  }
});

// ✅ Good - Explicit control
function handleSearchClick() {
  startNewSearch();
}
```

---

## Central Logic Functions

**Standard:** Extract complex logic into functions called by event handlers.

From `search.svelte` (trimmed):

```typescript
// Event Handlers - Respond to user actions
function handleSearchClick() {
  if (!searchInput.trim()) {
    return;
  }

  searchQuery = searchInput;
  currentPage = 1;
  hasSearched = true;
  startNewSearch(); // Saves the search, then fetches page 1 and the summary
}

// Paging is a view of the same search, not a new one
function handlePaginationClick(newPage: number) {
  currentPage = newPage;
  writeSearchUrl(); // Shared: writes #/search?searchQueryId=...&page=...
  fetchResults(); // Shared: GET /v1/search/results for the current page
}
```

`startNewSearch()`, `writeSearchUrl()` and `fetchResults()` are each called from several handlers and from `onMount` (when restoring a search from the URL), so the handlers stay short.

**Benefits:**
- Handlers stay simple
- Logic is reusable
- Easy to test

---

## Component Event Flow

**Standard Flow:**
```
User Action → Event Handler → Update State → Central Logic → UI Updates
```

**Example:**

Modal open state is a `?modal=` query parameter, not a local boolean, so a reload doesn't silently close it. See `url-state.md` for the full standard.

```typescript
import { onMount } from 'svelte';
import {
  followRouteQuery,
  getLiveRouteParam,
  updateRouteQuery,
} from '$lib/url';

// State
let modalParam = $state<string | null>(null);
let inputValue = $state('');
let isSubmitting = $state(false);

// Handlers
function handleAddClick() {
  inputValue = '';
  updateRouteQuery({ modal: 'add-item' });
  modalParam = 'add-item';
}

function handleModalCancel() {
  inputValue = '';
  updateRouteQuery({ modal: null });
  modalParam = null;
}

async function handleModalSubmit() {
  if (!inputValue.trim()) return;

  isSubmitting = true;
  try {
    await saveItem(inputValue);
    handleModalCancel(); // Close on success
  } catch (error) {
    console.error('Failed to save:', error);
  } finally {
    isSubmitting = false;
  }
}

// Restore on load, and on back, forward or an edited address
function applyRouteModal() {
  modalParam = getLiveRouteParam('modal');
}
onMount(applyRouteModal);
$effect(() => followRouteQuery(applyRouteModal));
```

---

## Inline vs Named Handlers

### Use Named Handlers For:
- Complex logic (>2 lines)
- Reused logic
- Logic that needs testing

### Use Inline Handlers For:
- Simple state toggles: `onclick={() => (isOpen = !isOpen)}`
- Simple assignments: `onclick={() => (count = 0)}`

---

## Form Handling

**Standard pattern:**
```typescript
// State
let formData = $state({ name: '', email: '' });
let errors = $state<Record<string, string>>({});
let isSubmitting = $state(false);

// Validation
function validateForm(): boolean {
  errors = {};
  if (!formData.name.trim()) {
    errors.name = 'Name is required';
  }
  return Object.keys(errors).length === 0;
}

// Handler
async function handleSubmit(event: Event) {
  event.preventDefault();
  if (!validateForm()) return;

  isSubmitting = true;
  try {
    await saveFormData(formData);
  } finally {
    isSubmitting = false;
  }
}
```

---

## Lifecycle vs Events

### Use onMount For:
- Initial data loading from URL
- Component initialization

```typescript
// From search.svelte (trimmed)
onMount(async () => {
  const { searchQueryId, page } = readRouteState();

  await fetchFilterOptions({ skipRagDefault: !!searchQueryId /* ... */ });

  if (searchQueryId) {
    await restoreSearch(searchQueryId, page);
  }
});
```

`readRouteState()` reads the hash querystring with `getLiveRouteParam()`. The same function runs again from `followRouteQuery` on back, forward and an edited address, since those don't run `onMount` again (see `url-state.md`).

### Use Event Handlers For:
- All user interactions after mount

---

## Anti-Patterns to Avoid

**Don't use $effect for user interactions**
```typescript
// Bad
$effect(() => {
  if (inputValue) doSomething();
});

// ✅ Good
function handleInputChange() {
  if (inputValue) doSomething();
}
```

**Don't put complex logic inline**
```svelte
<!-- Bad -->
<Button onclick={() => {
  if (!validate()) return;
  isSubmitting = true;
  fetch('/api/save', { ... })
}}>Save</Button>

<!-- ✅ Good -->
<Button onclick={handleSave}>Save</Button>
```

**Don't forget preventDefault on forms**
```typescript
// Bad
function handleSubmit() {
  saveData();
}

// ✅ Good
function handleSubmit(event: Event) {
  event.preventDefault();
  saveData();
}
```

---

## Quick Reference

### When to Use What

| Scenario | Solution |
|----------|----------|
| Button click | `handleXClick()` |
| Form submit | `handleXSubmit(event)` with `event.preventDefault()` |
| Keyboard shortcut | `handleXKeydown(event)` |
| Complex logic reused by handlers | Central function (no `handle` prefix) |
| Initial load | `onMount()` |
| Back, forward, edited address | `followRouteQuery()` in an `$effect()` |
| Browser API side effects | `$effect()` with cleanup |
| User interaction logic | **Never** `$effect()` |

---

## Examples From Codebase

- **search.svelte** - `handleSearchClick()`, `handlePaginationClick()`, `handleSearchKeydown()`, with shared `startNewSearch()`, `writeSearchUrl()` and `fetchResults()`

The modal example above is the target pattern (see `url-state.md`). Two panels already follow it: `search-query.svelte` keeps the open detail panel in `?id=`, and `search.svelte` keeps the content sidebar in `?userIntegrationContentId=`. Dialogs don't yet: `integration.svelte` keeps its Add and Configure dialogs in local `isModalOpen`/`isConfigModalOpen` booleans, and `user-integration.svelte`'s delete dialog uses a local `integrationToDelete`. `user-integration.svelte` and `user-session.svelte` do keep their pagination in the URL.

---

*Last Updated: 2026-12-23*
