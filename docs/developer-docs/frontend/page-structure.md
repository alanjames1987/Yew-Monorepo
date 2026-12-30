# Page Structure Standard

## Overview

This document defines the standard structure and organization for pages in this Svelte application.

## Core Principle: Self-Contained Svelte Files

Pages are self-contained `.svelte` files in `src/routes/`, with script and markup together (and scoped styles, if a page ever needs them).

### Why Self-Contained?

- Standard Svelte convention
- Everything that belongs to a page is in one file
- Scoped styles prevent CSS conflicts
- TypeScript works directly in `<script lang="ts">` tags

## Adding a Page

1. Create `src/routes/my-page.svelte`.
2. Import it in `src/App.svelte` and add it to the `routes` map. Wrap it with `authGuard` unless the page must work signed out (only `/login`, `/sign-up`, `/bootstrap` (a redirect to `/sign-up`), `/invite/:id`, `/oauth-register` and `/oauth-approve` are unguarded):

```typescript
import MyPage from './routes/my-page.svelte';

const routes = {
  // ...
  '/my-page': wrap({ component: MyPage as any, conditions: [authGuard] }),
};
```

3. Add a link to `src/lib/components/Sidebar.svelte` if the page belongs in the navigation.

Routes are hash routes (`#/my-page`), so put any view state in the hash querystring (see `url-state.md`).

## Page Template

```svelte
<script lang="ts">
  // 1. Imports
  import { onMount } from 'svelte';
  import * as Card from '$lib/components/ui/card';
  import { Button } from '$lib/components/ui/button';
  import { SidebarTrigger } from '$lib/components/ui/sidebar';

  // 2. Page state (Svelte 5 runes)
  let count = $state(0);

  // 3. Event handlers and logic
  function handleIncrementClick() {
    count++;
  }

  // 4. Lifecycle
  onMount(() => {
    // Read URL state, load data
  });
</script>

<!-- 5. Markup using Tailwind + shadcn components -->
<div class="container mx-auto p-4">
  <div class="mb-4">
    <SidebarTrigger />
  </div>

  <Card.Root>
    <Card.Content class="p-6">
      <h1 class="mb-4 text-2xl font-bold">Page Title</h1>
      <Button onclick={handleIncrementClick}>Count: {count}</Button>
    </Card.Content>
  </Card.Root>
</div>
```

New pages use runes mode (`$state`, `$derived`, `$effect`, `$props`) and `onclick`-style event attributes. `App.svelte` and `Sidebar.svelte` are the remaining legacy-mode components.

## Styling Strategy

Use this order of preference:

1. **Tailwind utility classes** - The primary styling method
   ```svelte
   <div class="flex items-center gap-4 rounded-lg p-6 shadow">
   ```

2. **shadcn components** - Pre-styled UI components from `$lib/components/ui/`
   ```svelte
   <Card.Root>
     <Card.Content>
       <Button>Click Me</Button>
     </Card.Content>
   </Card.Root>
   ```

3. **Scoped `<style>` tags** - For styles Tailwind can't express. No page uses one today.

4. **Global styles** - Only in `src/app.css`, which holds Tailwind and the theme tokens

## When to Extract Code

### Extract to `$lib` When:

- **Shared logic or helpers** - A focused module in `src/lib/`, named for what it does. Existing examples:
  - `$lib/api.ts` - `authenticatedFetch()`
  - `$lib/url.ts` - `getLiveRouteParam()`, `updateRouteQuery()`, `followRouteQuery()`
  - `$lib/config.ts` - Runtime `BACKEND_URL`
  - `$lib/integration-status.ts` - `getIntegrationStatusBadge()`
  - `$lib/integration-availability.ts` - The `IntegrationAvailability` type the backend returns
  - `$lib/utils.ts` - `cn()` and the shadcn type helpers
- **Svelte stores** - `$lib/stores/` (`auth.ts`, `theme.ts`)
- **Reusable runes logic** - `$lib/hooks/` (`is-mobile.svelte.ts`)

### Extract to Components When:

- A UI element is used on more than one page
- A section of a page has its own state and markup that can stand alone

Shared components go in `$lib/components/`, grouped in a folder when there are several related ones:

```
src/lib/components/
├── ui/                    # shadcn components
├── integration/           # DynamicIntegrationForm and its field components
├── tutorial/              # TutorialHost and step renderers
├── Sidebar.svelte
├── Markdown.svelte
└── ...
```

## Project File Organization

```
src/
├── routes/               # One .svelte file per page
├── lib/
│   ├── components/       # Shared components (ui/ for shadcn)
│   ├── stores/           # Svelte stores (auth, theme)
│   ├── hooks/            # Reusable runes logic
│   ├── tutorial/         # Tutorial engine, adapter and content
│   ├── api.ts            # authenticatedFetch()
│   ├── config.ts         # Runtime config (BACKEND_URL)
│   ├── url.ts            # Hash querystring helpers
│   └── utils.ts          # cn() and shadcn type helpers
├── app.css               # Global styles (Tailwind + theme)
├── main.ts               # App entry point
└── App.svelte            # Router setup and auth guard
```

## What NOT to Do

### Don't Split a Page Across Files by Type

**Bad:**
```
routes/
├── page1.svelte
├── page1.ts
├── page1.css
```

This loses Svelte's scoped styling, hides reactivity across files, and adds files to navigate. Keep the page in one `.svelte` file and extract reusable pieces to `$lib` instead.

### Don't Let a Page Grow Without Extracting

Several pages are large today (`search.svelte` and `user-integration-by-id.svelte` are each about 1,800 lines). When you add to a large page, move self-contained sections into components and shared logic into `$lib` rather than adding more to the page.

## Summary

- **Pages are self-contained `.svelte` files in `src/routes/`, registered in `App.svelte`**
- **New code uses runes mode**
- **Use Tailwind first, then shadcn components**
- **Extract logic and components when they're reused or stand alone**
