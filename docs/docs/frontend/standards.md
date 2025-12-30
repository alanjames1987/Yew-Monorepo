# Project Standards

This document outlines all technical standards and conventions for this Svelte project.

## Table of Contents

- [Architecture](#architecture)
- [Technology Stack](#technology-stack)
- [Routing](#routing)
- [Styling](#styling)
- [TypeScript](#typescript)
- [Svelte 5 Runes](#svelte-5-runes)
- [Component Structure](#component-structure)
- [File Naming](#file-naming)
- [Path Aliases](#path-aliases)
- [Deployment](#deployment)
- [Development Workflow](#development-workflow)

---

## Architecture

### Frontend-Only Application

**Standard:** This is a **frontend-only** Single Page Application (SPA) with **no server-side rendering (SSR)**.

**Why:**
- Simpler deployment and infrastructure
- No need for tRPC, API routes, or server-side logic
- All rendering happens in the browser
- Backend APIs are consumed as separate services

**Implications:**
- ❌ No server-side rendering
- ❌ No API routes in this codebase
- ❌ No server-side data fetching
- ✅ Can deploy as static files
- ✅ Works with any backend API
- ✅ Simple Docker deployment with nginx

---

## Technology Stack

### Core Technologies

| Technology | Version | Purpose |
|-----------|---------|---------|
| **Svelte** | 5.x | UI framework |
| **Vite** | 6.x | Build tool and dev server |
| **TypeScript** | 5.x | Type safety |
| **Tailwind CSS** | 3.x | Utility-first styling |
| **shadcn-svelte** | Latest | UI component library |
| **svelte-spa-router** | Latest | Client-side routing |
| **nginx** | Alpine | Production web server |
| **Docker** | Latest | Containerization |

### Why NOT SvelteKit?

**Standard:** We use **Svelte + Vite**, not SvelteKit.

**Reasons:**
- No need for SSR or server-side features
- Simpler, more explicit configuration
- No backend coupling
- Easier to understand for frontend-only apps
- Less "magic", more control

---

## Routing

### Hash-Based Routing

**Standard:** Use **hash-based routing** (`#/page1`) with `svelte-spa-router`.

**Why Hash Routing:**
- ✅ No page reloads between routes (browser handles natively)
- ✅ No server configuration needed
- ✅ No nginx rewrite rules required
- ✅ Regular `<a href="#/page1">` tags work without custom components
- ✅ Browser back/forward buttons work automatically
- ✅ Simple and pragmatic

**Why NOT History API routing:**
- ❌ Requires complex server-side configuration
- ❌ Needs custom Link components to prevent page reloads
- ❌ More Docker/nginx complexity
- ❌ Only benefit is slightly cleaner URLs

### Route Structure

**Location:** `src/routes/`

**Convention:**
```
src/routes/
├── page1.svelte   → #/page1
├── page2.svelte   → #/page2
└── page3.svelte   → #/page3
```

**Router Configuration:** `src/App.svelte`
```typescript
import Router from 'svelte-spa-router'

const routes = {
  '/page1': Page1,
  '/page2': Page2,
  '/page3': Page3,
}
```

---

## Styling

### Tailwind-First Approach

**Standard:** Use **Tailwind CSS** as the primary styling method.

**Styling Hierarchy (in order of preference):**

1. **Tailwind utility classes** (primary)
   ```svelte
   <div class="flex items-center gap-4 p-6 bg-white rounded-lg shadow">
   ```

2. **shadcn-svelte components** (pre-styled)
   ```svelte
   <Card class="p-6">
     <Button>Click Me</Button>
   </Card>
   ```

3. **Component-scoped styles** (when Tailwind can't achieve the design)
   ```svelte
   <style>
     .custom-animation {
       animation: slide 0.3s ease-in-out;
     }
   </style>
   ```

4. **Global styles** (only in `src/app.css`)
   ```css
   @tailwind base;
   @tailwind components;
   @tailwind utilities;
   ```

### UI Components

**Standard:** Use **shadcn-svelte** for all UI components.

**Location:** `src/lib/components/ui/`

**Why shadcn-svelte:**
- Built with Tailwind CSS
- Accessible by default
- Customizable source code (not a package)
- Copy/paste philosophy - we own the code

**Custom Components:**
- Only create when shadcn doesn't provide it
- Keep in `src/lib/components/` (not in `ui/`)

---

## TypeScript

### TypeScript Everywhere

**Standard:** Use **TypeScript** for all `.ts` and `.svelte` files.

**Configuration:**
- `tsconfig.json` - Main TypeScript config
- `tsconfig.node.json` - Node/Vite config
- `src/vite-env.d.ts` - Vite type definitions

**In Svelte files:**
```svelte
<script lang="ts">
  // Always include lang="ts"
  let count: number = 0
</script>
```

**Type definitions:**
- Put shared types in `src/lib/types.ts`
- Keep component-specific types in the component file

---

## Svelte 5 Runes

### Standard: Use Svelte 5 Runes for Reactivity

**Svelte 5 introduces "runes"** - special syntax for declaring reactive state and behavior.

### Core Runes

#### `$state` - Reactive State

Use `$state()` for all component state that triggers re-renders.

```typescript
// ✅ Good
let count = $state(0);
let user = $state<User | null>(null);
let items = $state<Item[]>([]);

// ❌ Bad - Not reactive
let count = 0;
```

**Array/Object Mutation:**
```typescript
let items = $state<Item[]>([]);

// ✅ Both work - Svelte tracks deeply
items.push(newItem);        // Mutate in place
items = [...items, newItem]; // Reassign
```

#### `$derived` - Computed Values

Use `$derived()` for values computed from other reactive state.

```typescript
let count = $state(0);
let doubled = $derived(count * 2);
let isEven = $derived(count % 2 === 0);
```

**Complex derivations:**
```typescript
let users = $state<User[]>([]);
let activeUsers = $derived(users.filter(u => u.active));
let userCount = $derived(users.length);
```

#### `$effect` - Side Effects

**Standard:** Use `$effect()` sparingly - only for side effects, never for user interaction logic.

**✅ Good Use Cases:**

**Browser API side effects:**
```typescript
$effect(() => {
  document.title = `Count: ${count}`;
});
```

**Event listener setup/cleanup:**
```typescript
$effect(() => {
  const handler = () => {
    currentPath = window.location.hash || '#/';
  };
  window.addEventListener('hashchange', handler);
  return () => window.removeEventListener('hashchange', handler);
});
```

**❌ Bad Use Cases:**

**User interaction logic:**
```typescript
// ❌ Bad - Creates reactive loops, hard to debug
$effect(() => {
  if (searchInput) {
    performSearch();
  }
});

// ✅ Good - Use event handlers instead
function handleSearchClick() {
  if (searchInput.trim()) {
    performSearch();
  }
}
```

**State synchronization:**
```typescript
// ❌ Bad - Unnecessary reactivity
$effect(() => {
  derivedValue = baseValue * 2;
});

// ✅ Good - Use $derived
let derivedValue = $derived(baseValue * 2);
```

**See [event-handling.md](./event-handling.md) for more on when to use `$effect` vs event handlers.**

#### `$props` - Component Props

Use `$props()` to declare component props with TypeScript types.

```typescript
let {
  title,
  count = 0,  // Default value
  onClick
}: {
  title: string;
  count?: number;
  onClick: () => void;
} = $props();
```

**With interface:**
```typescript
interface Props {
  title: string;
  count?: number;
  onClick: () => void;
}

let { title, count = 0, onClick }: Props = $props();
```

#### `$bindable` - Two-Way Binding

Use `$bindable()` for props that can be bound with `bind:` from parent.

```typescript
let {
  value = $bindable(''),
  isOpen = $bindable(false)
}: {
  value?: string;
  isOpen?: boolean;
} = $props();
```

**Usage from parent:**
```svelte
<MyComponent bind:value={myValue} bind:isOpen={modalOpen} />
```

### Rune Usage Patterns

#### Component State Management

```typescript
// State
let isLoading = $state(false);
let error = $state<string | null>(null);
let data = $state<Data[]>([]);

// Derived
let hasData = $derived(data.length > 0);
let isEmpty = $derived(!isLoading && data.length === 0);

// Event handler (not $effect!)
async function handleLoad() {
  isLoading = true;
  error = null;

  try {
    data = await fetchData();
  } catch (e) {
    error = e.message;
  } finally {
    isLoading = false;
  }
}
```

#### Form State

```typescript
let formData = $state({
  name: '',
  email: '',
});

let isValid = $derived(
  formData.name.length > 0 &&
  formData.email.includes('@')
);

function handleSubmit() {
  if (!isValid) return;
  // Submit form
}
```

### Migration from Svelte 4

| Svelte 4 | Svelte 5 |
|----------|----------|
| `let count = 0` | `let count = $state(0)` |
| `$: doubled = count * 2` | `let doubled = $derived(count * 2)` |
| `$: { sideEffect() }` | `$effect(() => { sideEffect() })` |
| `export let prop` | `let { prop } = $props()` |
| `export let value` (bindable) | `let { value = $bindable() } = $props()` |

### Best Practices

1. **Use `$state` for all reactive values**
2. **Use `$derived` for computed values** (not manual assignments)
3. **Use event handlers for user interactions** (not `$effect`)
4. **Use `$effect` only for side effects** (DOM, event listeners, external APIs)
5. **Always provide types** for `$state` and `$props`
6. **Use `$bindable` sparingly** - prefer one-way data flow when possible

---

## Component Structure

### Svelte 5 Component API

**Standard:** Use **Svelte 5 `mount()` API**, not the old `new Component()` API.

**Entry Point (`src/main.ts`):**
```typescript
import { mount } from 'svelte'
import App from './App.svelte'

mount(App, {
  target: document.getElementById('app')!,
})
```

**Why:**
- Svelte 5 requirement
- Old `new Component()` syntax no longer works
- Modern, supported API

### Component Organization

See [page_structure.md](./page_structure.md) for detailed page structure standards.

**Summary:**
- Pages: Self-contained `.svelte` files in `src/routes/`
- UI Components: `src/lib/components/ui/` (shadcn)
- Custom Components: `src/lib/components/`
- Utilities: `src/lib/utils.ts`
- Types: `src/lib/types.ts`
- Constants: `src/lib/constants.ts`

---

## File Naming

### Naming Conventions

**Standard:**

| File Type | Convention | Example |
|-----------|------------|---------|
| Pages | lowercase | `page1.svelte` |
| Components | PascalCase | `Navbar.svelte` |
| UI Components | lowercase | `button.svelte`, `card.svelte` |
| Utilities | camelCase | `utils.ts` |
| Types | camelCase | `types.ts` |
| Constants | camelCase | `constants.ts` |

**Why:**
- Pages: Simple, URL-friendly
- Components: Clear distinction from pages, React-like
- UI Components: shadcn convention (lowercase)
- Files: Standard JavaScript/TypeScript convention

---

## Path Aliases

### $lib Alias

**Standard:** Use **`$lib`** alias for imports from `src/lib/`.

**Configuration:** `vite.config.ts` and `tsconfig.json`

**Usage:**
```typescript
// ✅ Good
import { cn } from '$lib/utils'
import Card from '$lib/components/ui/card.svelte'

// ❌ Bad
import { cn } from '../lib/utils'
import Card from '../lib/components/ui/card.svelte'
```

**Why:**
- Cleaner imports
- No relative path hell (`../../../`)
- Easy to refactor and move files
- SvelteKit-like convention

---

## Deployment

### Docker with nginx

**Standard:** Deploy using **Docker** with **nginx** serving static files.

**Files:**
- `Dockerfile` - Multi-stage build (Node → nginx)
- `docker-compose.yml` - Local testing
- `nginx.conf` - nginx configuration
- `.dockerignore` - Exclude unnecessary files

**Build Process:**
1. Stage 1: Build app with Node.js (`npm run build`)
2. Stage 2: Serve with nginx (tiny Alpine image)

**Why nginx:**
- Lightweight (~10MB Docker image)
- High performance for static files
- Industry standard
- Simple configuration

**Commands:**
```bash
# Build and run with docker-compose
docker-compose up --build

# Or manually
docker build -t svelte-app .
docker run -p 8080:80 svelte-app
```

**Port:** Application runs on port 80 inside container, exposed as 8080.

---

## Development Workflow

### Package Manager

**Standard:** Use **npm** (not yarn, pnpm, or bun).

**Why:**
- Comes with Node.js
- Standard, predictable
- Good lockfile support

### Scripts

**Standard npm scripts:**

```json
{
  "dev": "vite",              // Start dev server
  "build": "vite build",      // Build for production
  "preview": "vite preview",  // Preview production build
  "check": "svelte-check --tsconfig ./tsconfig.json"  // Type checking
}
```

### Development Server

**Standard:** Use **Vite dev server** on port 5173.

```bash
npm run dev
```

**Features:**
- Hot Module Replacement (HMR)
- Fast startup
- Fast rebuilds
- Hash routing works automatically

### Build Process

**Standard:** Build to `dist/` directory.

```bash
npm run build
```

**Output:**
- `dist/index.html` - Entry point
- `dist/assets/` - JS, CSS, images with hashed filenames

### Version Control

**Standard:** Git with `.gitignore` excluding:
- `node_modules/`
- `dist/`
- `.env` files
- OS files (`.DS_Store`)

---

## Key Decisions & Trade-offs

### Why These Choices?

| Decision | Reason |
|----------|--------|
| **Svelte (not React/Vue)** | Simpler, less boilerplate, better performance |
| **No SvelteKit** | Frontend-only app, no need for SSR |
| **Hash routing** | Simplicity over URL aesthetics |
| **Tailwind CSS** | Utility-first, fast development |
| **shadcn-svelte** | Own the code, accessible, customizable |
| **Docker + nginx** | Production-ready, efficient, standard |
| **TypeScript** | Type safety, better DX |

### What We're NOT Using

- ❌ SvelteKit (too much for frontend-only)
- ❌ History API routing (unnecessary complexity)
- ❌ CSS-in-JS (Tailwind is sufficient)
- ❌ State management library (Svelte stores are enough)
- ❌ Testing framework (not yet - add when needed)

---

## Quick Reference

**Start development:**
```bash
npm run dev
```

**Build for production:**
```bash
npm run build
```

**Run in Docker:**
```bash
docker-compose up --build
```

**Access routes:**
- Dev: `http://localhost:5173/#/page1`
- Docker: `http://localhost:8080/#/page1`

**File structure:**
```
src/
├── routes/          # Pages (*.svelte)
├── lib/
│   ├── components/  # Reusable components
│   │   └── ui/     # shadcn components
│   └── utils.ts    # Utilities
├── app.css         # Global styles
└── App.svelte      # Router
```

---

## Related Documentation

- [Event Handling Standards](./event-handling.md) - Event-driven architecture and patterns
- [Page Structure Standards](./page_structure.md) - Detailed page organization
- [Original Plan](./plan.md) - Initial project setup plan

---

*Last Updated: 2025-12-30*








TODO:

add in frontend application wide accessibility support, like consistent focus boarders for all elements