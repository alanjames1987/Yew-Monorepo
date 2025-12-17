<script lang="ts">
  import Sidebar from '$lib/components/Sidebar.svelte';
  import SidebarToggle from '$lib/components/SidebarToggle.svelte';
  import ThemeSelector from '$lib/components/ThemeSelector.svelte';
  import ToastContainer from '$lib/components/ToastContainer.svelte';
  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';

  type Tab =
    | 'search'
    | 'buttons'
    | 'inputs'
    | 'cards'
    | 'badges'
    | 'loading'
    | 'alerts'
    | 'toasts'
    | 'pagination'
    | 'theme';

  const tabs: { id: Tab; label: string }[] = [
    { id: 'search', label: 'Search Results' },
    { id: 'buttons', label: 'Buttons' },
    { id: 'inputs', label: 'Input Fields' },
    { id: 'cards', label: 'Cards' },
    { id: 'badges', label: 'Badges & Tags' },
    { id: 'loading', label: 'Loading States' },
    { id: 'alerts', label: 'Alerts & Messages' },
    { id: 'toasts', label: 'Toast Notifications' },
    { id: 'pagination', label: 'Pagination' },
    { id: 'theme', label: 'Theme Selector' },
  ];

  let activeTab = $state<Tab>('search');

  let searchResults = $state([
    {
      title: 'Meeting Tomorrow at 2pm',
      body: "Hey team, just a reminder about our meeting tomorrow at 2pm. We'll be discussing the Q4 roadmap and reviewing the latest sprint results. Please come prepared with your updates.",
      url: 'gmail.com/mail/u/0/#inbox/abc123',
      icon: '📧',
      source: 'Gmail',
    },
    {
      title: 'Project Documentation - Getting Started',
      body: 'This guide will help you get started with the project. It covers installation, configuration, and basic usage patterns. Make sure to read through the prerequisites section before beginning.',
      url: 'drive.google.com/file/d/xyz789',
      icon: '📄',
      source: 'Google Drive',
    },

    {
      title: 'Design System Updates - Slack Thread',
      body: "The new design system is live! Check out the updated components in Figma. We've added dark mode support and improved accessibility across all components.",
      url: 'slack.com/archives/C12345/p1234567890',
      icon: '💬',
      source: 'Slack',
    },
  ]);

  // Sidebar state
  let sidebarOpen = $state(false);
  let currentPath = $state(window.location.hash || '#/');

  $effect(() => {
    const handler = () => {
      currentPath = window.location.hash || '#/';
    };
    window.addEventListener('hashchange', handler);
    return () => window.removeEventListener('hashchange', handler);
  });

  // Toast state
  type ToastPosition = 'top-left' | 'top' | 'top-right' | 'bottom-left' | 'bottom' | 'bottom-right';
  let toastPosition = $state<ToastPosition>('top-right');
  let toastContainer: any;

  // Pagination state
  let currentPage = $state(1);
  let totalPages = 10;

  // shadcn-svelte demo state
  let shadcnInputValue = $state('shadcn input');
</script>

<SidebarToggle onClick={() => (sidebarOpen = true)} />
<Sidebar isOpen={sidebarOpen} onClose={() => (sidebarOpen = false)} {currentPath} />

<div class="mx-auto min-h-screen max-w-4xl bg-background p-6 text-foreground">
  <!-- Tabs -->
  <nav class="mb-8 border-b border-border">
    <div class="flex flex-wrap gap-6">
      {#each tabs as tab}
        <button
          onclick={() => (activeTab = tab.id)}
          class="pb-3 text-sm font-medium transition-colors
            {activeTab === tab.id
            ? 'border-b-2 border-primary text-primary'
            : 'text-muted-foreground hover:text-foreground'}"
        >
          {tab.label}
        </button>
      {/each}
    </div>
  </nav>

  <!-- Search Result Items -->
  {#if activeTab === 'search'}
    <section class="mb-12">
      <h2 class="mb-6 text-2xl font-bold">Search Result Items</h2>
      <div class="space-y-6">
        {#each searchResults as result}
          <!-- Search Result Item -->
          <div class="group">
            <!-- Title (clickable) -->
            <a
              href={`#/search?q=${encodeURIComponent(result.title)}`}
              class="mb-1 block cursor-pointer text-xl text-primary visited:text-primary/70 hover:underline"
            >
              {result.title}
            </a>

            <!-- URL -->
            <div class="mb-2 text-sm text-muted-foreground">
              {result.url}
            </div>

            <!-- Body/Snippet -->
            <p class="mb-2 text-sm leading-relaxed text-foreground">
              {result.body}
            </p>

            <!-- Source line with icon and name -->
            <div class="flex items-center gap-2">
              <span class="text-sm text-muted-foreground">Source:</span>
              <span class="text-sm text-muted-foreground">{result.icon}</span>
              <span class="text-sm text-muted-foreground">{result.source}</span>
            </div>
          </div>
        {/each}
      </div>
    </section>
  {/if}

  <!-- Buttons -->
  {#if activeTab === 'buttons'}
    <section class="mb-12">
      <h2 class="mb-6 text-2xl font-bold">Buttons</h2>
      <div class="flex flex-wrap gap-4">
        <!-- Primary Button -->
        <button
          class="rounded-md bg-primary px-4 py-2 text-primary-foreground transition-colors hover:bg-primary/90"
        >
          Primary Button
        </button>

        <!-- Secondary Button -->
        <button
          class="rounded-md bg-secondary px-4 py-2 text-secondary-foreground transition-colors hover:bg-secondary/80"
        >
          Secondary Button
        </button>

        <!-- Outline Button -->
        <button
          class="rounded-md border border-input bg-background px-4 py-2 text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          Outline Button
        </button>

        <!-- Destructive Button -->
        <button
          class="rounded-md bg-destructive px-4 py-2 text-destructive-foreground transition-colors hover:bg-destructive/90"
        >
          Delete
        </button>

        <!-- Disabled Button -->
        <button
          class="cursor-not-allowed rounded-md bg-muted px-4 py-2 text-muted-foreground"
          disabled
        >
          Disabled
        </button>

        <!-- Small Button -->
        <button
          class="rounded-md bg-primary px-3 py-1 text-sm text-primary-foreground transition-colors hover:bg-primary/90"
        >
          Small Button
        </button>

        <!-- Large Button -->
        <button
          class="rounded-md bg-primary px-6 py-3 text-lg text-primary-foreground transition-colors hover:bg-primary/90"
        >
          Large Button
        </button>
      </div>

      <div class="mt-8 space-y-4 rounded-lg border border-border bg-card p-4">
        <h3 class="text-lg font-semibold">shadcn-svelte Buttons</h3>
        <p class="text-sm text-muted-foreground">
          Generated via the shadcn-svelte CLI (variants/default styles).
        </p>
        <div class="flex flex-wrap gap-3">
          <Button>Default</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="destructive">Destructive</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="link">Link</Button>
          <Button size="sm">Small</Button>
          <Button size="lg">Large</Button>
          <Button size="icon" aria-label="Icon button">🔍</Button>
        </div>
      </div>
    </section>
  {/if}

  <!-- Input Fields -->
  {#if activeTab === 'inputs'}
    <section class="mb-12">
      <h2 class="mb-6 text-2xl font-bold">Input Fields</h2>
      <div class="space-y-4">
        <!-- Text Input -->
        <div>
          <label
            for="text-input"
            class="mb-1 block text-sm font-medium text-foreground"
            >Text Input</label
          >
          <input
            id="text-input"
            type="text"
            placeholder="Enter text..."
            class="w-full rounded-md border border-input bg-background px-3 py-2 text-foreground focus:border-transparent focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <!-- Email Input -->
        <div>
          <label
            for="email-input"
            class="mb-1 block text-sm font-medium text-foreground"
            >Email Input</label
          >
          <input
            id="email-input"
            type="email"
            placeholder="you@example.com"
            class="w-full rounded-md border border-input bg-background px-3 py-2 text-foreground focus:border-transparent focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <!-- Password Input -->
        <div>
          <label
            for="password-input"
            class="mb-1 block text-sm font-medium text-foreground"
            >Password Input</label
          >
          <input
            id="password-input"
            type="password"
            placeholder="••••••••"
            class="w-full rounded-md border border-input bg-background px-3 py-2 text-foreground focus:border-transparent focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <!-- Search Input -->
        <div>
          <label
            for="search-input"
            class="mb-1 block text-sm font-medium text-foreground"
            >Search Input</label
          >
          <input
            id="search-input"
            type="search"
            placeholder="Search..."
            class="w-full rounded-md border border-input bg-background px-3 py-2 text-foreground focus:border-transparent focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <!-- Textarea -->
        <div>
          <label
            for="textarea-input"
            class="mb-1 block text-sm font-medium text-foreground"
            >Textarea</label
          >
          <textarea
            id="textarea-input"
            placeholder="Enter longer text..."
            rows="4"
            class="w-full rounded-md border border-input bg-background px-3 py-2 text-foreground focus:border-transparent focus:outline-none focus:ring-2 focus:ring-ring"
          ></textarea>
        </div>

        <!-- Input with Error -->
        <div>
          <label
            for="error-input"
            class="mb-1 block text-sm font-medium text-foreground"
            >Input with Error</label
          >
          <input
            id="error-input"
            type="text"
            placeholder="Enter text..."
            class="w-full rounded-md border border-destructive bg-background px-3 py-2 text-foreground focus:border-transparent focus:outline-none focus:ring-2 focus:ring-destructive"
          />
          <p class="mt-1 text-sm text-destructive">This field is required</p>
        </div>
      </div>

      <div class="mt-8 space-y-4 rounded-lg border border-border bg-card p-4">
        <h3 class="text-lg font-semibold">shadcn-svelte Inputs</h3>
        <p class="text-sm text-muted-foreground">
          Generated via the shadcn-svelte CLI (default and file variants).
        </p>
        <div class="grid gap-4 md:grid-cols-2">
          <div class="space-y-2">
            <Input
              placeholder="shadcn input"
              bind:value={shadcnInputValue}
              aria-label="shadcn input"
            />
            <p class="text-sm text-muted-foreground">
              Value: <span class="text-foreground">{shadcnInputValue}</span>
            </p>
          </div>
          <div class="space-y-2">
            <Input type="file" aria-label="Upload file" />
            <p class="text-sm text-muted-foreground">File input styling</p>
          </div>
        </div>
      </div>
    </section>
  {/if}

  <!-- Cards -->
  {#if activeTab === 'cards'}
    <section class="mb-12">
      <h2 class="mb-6 text-2xl font-bold">Cards</h2>
      <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <!-- Basic Card -->
        <div
          class="rounded-lg border border-border bg-card p-6 text-card-foreground transition-shadow hover:shadow-lg"
        >
          <h3 class="mb-2 text-lg font-semibold">Card Title</h3>
          <p class="mb-4 text-sm text-muted-foreground">
            This is a basic card with some content inside it.
          </p>
          <button
            class="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Action
          </button>
        </div>

        <!-- Card with Badge -->
        <div
          class="rounded-lg border border-border bg-card p-6 text-card-foreground transition-shadow hover:shadow-lg"
        >
          <div class="mb-2 flex items-start justify-between">
            <h3 class="text-lg font-semibold">Gmail Integration</h3>
            <span
              class="rounded-full bg-primary/10 px-2 py-1 text-xs font-medium text-primary"
              >Active</span
            >
          </div>
          <p class="mb-4 text-sm text-muted-foreground">
            Connected 2 days ago. Last sync: 5 minutes ago.
          </p>
          <div class="flex gap-2">
            <button
              class="rounded-md border border-input bg-background px-3 py-1 text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
            >
              Pause
            </button>
            <button
              class="px-3 py-1 text-sm text-destructive transition-colors hover:text-destructive/90"
            >
              Delete
            </button>
          </div>
        </div>

        <!-- Card with Icon -->
        <div
          class="rounded-lg border border-border bg-card p-6 text-card-foreground transition-shadow hover:shadow-lg"
        >
          <div class="mb-2 flex items-center gap-3">
            <span class="text-2xl">📧</span>
            <h3 class="text-lg font-semibold">Email Search</h3>
          </div>
          <p class="mb-4 text-sm text-muted-foreground">
            Search through all your email messages across accounts.
          </p>
          <button
            class="w-full rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Search Emails
          </button>
        </div>
      </div>
    </section>
  {/if}

  <!-- Badges & Tags -->
  {#if activeTab === 'badges'}
    <section class="mb-12">
      <h2 class="mb-6 text-2xl font-bold">Badges & Tags</h2>
      <div class="flex flex-wrap gap-3">
        <span
          class="rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-sm font-medium text-primary"
          >Info</span
        >
        <span
          class="rounded-full border border-primary/30 bg-primary/20 px-3 py-1 text-sm font-medium text-primary"
          >Success</span
        >
        <span
          class="rounded-full border border-border bg-accent px-3 py-1 text-sm font-medium text-accent-foreground"
          >Warning</span
        >
        <span
          class="rounded-full border border-destructive/20 bg-destructive/10 px-3 py-1 text-sm font-medium text-destructive"
          >Error</span
        >
        <span
          class="rounded-full border border-border bg-muted px-3 py-1 text-sm font-medium text-muted-foreground"
          >Default</span
        >
        <span
          class="rounded-full border border-border bg-secondary px-3 py-1 text-sm font-medium text-secondary-foreground"
          >Active</span
        >
        <span
          class="rounded-full border border-border bg-muted/50 px-3 py-1 text-sm font-medium text-muted-foreground"
          >Inactive</span
        >
      </div>
    </section>
  {/if}

  <!-- Loading States -->
  {#if activeTab === 'loading'}
    <section class="mb-12">
      <h2 class="mb-6 text-2xl font-bold">Loading States</h2>
      <div class="space-y-6">
        <!-- Spinner -->
        <div>
          <h3 class="mb-2 text-sm font-medium text-foreground">Spinner</h3>
          <div class="flex items-center gap-4">
            <div
              class="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"
            ></div>
            <div
              class="h-6 w-6 animate-spin rounded-full border-4 border-foreground border-t-transparent"
            ></div>
            <div
              class="h-4 w-4 animate-spin rounded-full border-4 border-primary border-t-transparent"
            ></div>
          </div>
        </div>

        <!-- Loading Button -->
        <div>
          <h3 class="mb-2 text-sm font-medium text-foreground">
            Loading Button
          </h3>
          <button
            class="flex cursor-not-allowed items-center gap-2 rounded-md bg-primary px-4 py-2 text-primary-foreground opacity-75"
          >
            <div
              class="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent"
            ></div>
            Loading...
          </button>
        </div>

        <!-- Skeleton Loading -->
        <div>
          <h3 class="mb-2 text-sm font-medium text-foreground">
            Skeleton Loading
          </h3>
          <div class="max-w-md space-y-3 rounded-lg border border-border p-6">
            <div class="h-6 animate-pulse rounded bg-muted"></div>
            <div class="h-4 w-3/4 animate-pulse rounded bg-muted"></div>
            <div class="h-4 w-1/2 animate-pulse rounded bg-muted"></div>
          </div>
        </div>
      </div>
    </section>
  {/if}

  <!-- Alerts & Messages -->
  {#if activeTab === 'alerts'}
    <section class="mb-12">
      <h2 class="mb-6 text-2xl font-bold">Alerts & Messages</h2>
      <div class="space-y-4">
        <!-- Success Alert -->
        <div
          class="flex items-start gap-3 rounded-lg border border-primary/20 bg-primary/10 px-4 py-3"
        >
          <span class="text-xl text-primary">✓</span>
          <div>
            <h4 class="font-medium text-primary">Success!</h4>
            <p class="text-sm text-primary/90">
              Your integration has been connected successfully.
            </p>
          </div>
        </div>

        <!-- Error Alert -->
        <div
          class="flex items-start gap-3 rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3"
        >
          <span class="text-xl text-destructive">✕</span>
          <div>
            <h4 class="font-medium text-destructive">Error</h4>
            <p class="text-sm text-destructive/90">
              Failed to connect to the server. Please try again.
            </p>
          </div>
        </div>

        <!-- Warning Alert -->
        <div
          class="flex items-start gap-3 rounded-lg border border-border bg-accent px-4 py-3"
        >
          <span class="text-xl text-accent-foreground">⚠</span>
          <div>
            <h4 class="font-medium text-accent-foreground">Warning</h4>
            <p class="text-sm text-accent-foreground/90">
              Your session will expire in 5 minutes.
            </p>
          </div>
        </div>

        <!-- Info Alert -->
        <div
          class="flex items-start gap-3 rounded-lg border border-border bg-muted px-4 py-3"
        >
          <span class="text-xl text-foreground">ℹ</span>
          <div>
            <h4 class="font-medium text-foreground">Info</h4>
            <p class="text-sm text-muted-foreground">
              New features are available in this version.
            </p>
          </div>
        </div>
      </div>
    </section>
  {/if}

  <!-- Toast Notifications -->
  {#if activeTab === 'toasts'}
    <section class="mb-12">
      <h2 class="mb-6 text-2xl font-bold">Toast Notifications</h2>

      <!-- Position Selector -->
      <div class="mb-8">
        <h3 class="mb-4 text-lg font-semibold text-foreground">Position</h3>
        <p class="mb-4 text-sm text-muted-foreground">
          Current position: <span class="font-medium text-foreground">{toastPosition}</span>
        </p>
        <div class="flex flex-wrap gap-2">
          <button
            onclick={() => (toastPosition = 'top-left')}
            class="rounded-md border px-3 py-2 text-sm transition-colors {toastPosition === 'top-left'
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground'}"
          >
            Top Left
          </button>
          <button
            onclick={() => (toastPosition = 'top')}
            class="rounded-md border px-3 py-2 text-sm transition-colors {toastPosition === 'top'
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground'}"
          >
            Top
          </button>
          <button
            onclick={() => (toastPosition = 'top-right')}
            class="rounded-md border px-3 py-2 text-sm transition-colors {toastPosition === 'top-right'
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground'}"
          >
            Top Right
          </button>
          <button
            onclick={() => (toastPosition = 'bottom-left')}
            class="rounded-md border px-3 py-2 text-sm transition-colors {toastPosition === 'bottom-left'
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground'}"
          >
            Bottom Left
          </button>
          <button
            onclick={() => (toastPosition = 'bottom')}
            class="rounded-md border px-3 py-2 text-sm transition-colors {toastPosition === 'bottom'
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground'}"
          >
            Bottom
          </button>
          <button
            onclick={() => (toastPosition = 'bottom-right')}
            class="rounded-md border px-3 py-2 text-sm transition-colors {toastPosition === 'bottom-right'
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground'}"
          >
            Bottom Right
          </button>
        </div>
      </div>

      <!-- Toast Type Examples -->
      <div class="mb-8">
        <h3 class="mb-4 text-lg font-semibold text-foreground">Toast Types</h3>
        <p class="mb-4 text-sm text-muted-foreground">
          Click a button to show a toast notification.
        </p>
        <div class="flex flex-wrap gap-3">
          <button
            onclick={() => toastContainer?.addToast('Profile updated successfully!', 'success')}
            class="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Show Success
          </button>
          <button
            onclick={() => toastContainer?.addToast('Failed to save changes. Please try again.', 'error')}
            class="rounded-md bg-destructive px-4 py-2 text-sm text-destructive-foreground transition-colors hover:bg-destructive/90"
          >
            Show Error
          </button>
          <button
            onclick={() => toastContainer?.addToast('Your session will expire in 5 minutes.', 'warning')}
            class="rounded-md border border-border bg-accent px-4 py-2 text-sm text-accent-foreground transition-colors hover:bg-accent/80"
          >
            Show Warning
          </button>
          <button
            onclick={() => toastContainer?.addToast('New features are available in this version.', 'info')}
            class="rounded-md border border-input bg-background px-4 py-2 text-sm text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            Show Info
          </button>
        </div>
      </div>

      <!-- Custom Duration -->
      <div class="mb-8">
        <h3 class="mb-4 text-lg font-semibold text-foreground">Custom Duration</h3>
        <p class="mb-4 text-sm text-muted-foreground">
          Create toasts with custom durations.
        </p>
        <div class="flex flex-wrap gap-3">
          <button
            onclick={() => toastContainer?.addToast('This toast will dismiss in 2 seconds.', 'info', 2000)}
            class="rounded-md border border-input bg-background px-4 py-2 text-sm text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            2 Seconds
          </button>
          <button
            onclick={() => toastContainer?.addToast('This toast will dismiss in 10 seconds.', 'info', 10000)}
            class="rounded-md border border-input bg-background px-4 py-2 text-sm text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            10 Seconds
          </button>
          <button
            onclick={() => toastContainer?.addToast('This toast stays forever (duration = 0).', 'info', 0)}
            class="rounded-md border border-input bg-background px-4 py-2 text-sm text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            No Auto-Dismiss
          </button>
        </div>
      </div>

      <!-- Stack Demo -->
      <div class="mb-8">
        <h3 class="mb-4 text-lg font-semibold text-foreground">Stack Multiple Toasts</h3>
        <p class="mb-4 text-sm text-muted-foreground">
          Create multiple toasts to see how they stack.
        </p>
        <button
          onclick={() => {
            toastContainer?.addToast('First notification', 'info');
            setTimeout(() => toastContainer?.addToast('Second notification', 'success'), 200);
            setTimeout(() => toastContainer?.addToast('Third notification', 'warning'), 400);
            setTimeout(() => toastContainer?.addToast('Fourth notification', 'error'), 600);
          }}
          class="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90"
        >
          Show 4 Toasts
        </button>
      </div>
    </section>
  {/if}

  <!-- Pagination -->
  {#if activeTab === 'pagination'}
    <section class="mb-12">
      <h2 class="mb-6 text-2xl font-bold">Pagination</h2>

      <!-- Basic Pagination -->
      <div class="mb-8">
        <h3 class="mb-4 text-lg font-semibold text-foreground">Basic Pagination</h3>
        <div class="flex items-center justify-center gap-2">
          <button
            onclick={() => currentPage > 1 && currentPage--}
            disabled={currentPage === 1}
            class="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            Previous
          </button>

          {#each Array(totalPages) as _, i}
            {#if i + 1 === 1 || i + 1 === totalPages || (i + 1 >= currentPage - 1 && i + 1 <= currentPage + 1)}
              <button
                onclick={() => (currentPage = i + 1)}
                class="rounded-md border px-3 py-2 text-sm transition-colors {currentPage === i + 1
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground'}"
              >
                {i + 1}
              </button>
            {:else if i + 1 === currentPage - 2 || i + 1 === currentPage + 2}
              <span class="px-2 text-muted-foreground">...</span>
            {/if}
          {/each}

          <button
            onclick={() => currentPage < totalPages && currentPage++}
            disabled={currentPage === totalPages}
            class="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next
          </button>
        </div>
        <p class="mt-4 text-center text-sm text-muted-foreground">
          Page {currentPage} of {totalPages}
        </p>
      </div>

      <!-- Compact Pagination -->
      <div class="mb-8">
        <h3 class="mb-4 text-lg font-semibold text-foreground">Compact Pagination</h3>
        <div class="flex items-center justify-center gap-2">
          <button
            onclick={() => currentPage > 1 && currentPage--}
            disabled={currentPage === 1}
            class="rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            ‹
          </button>

          <span class="px-3 text-sm text-foreground">
            {currentPage} / {totalPages}
          </span>

          <button
            onclick={() => currentPage < totalPages && currentPage++}
            disabled={currentPage === totalPages}
            class="rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            ›
          </button>
        </div>
      </div>

      <!-- Simple Pagination (Just Numbers) -->
      <div class="mb-8">
        <h3 class="mb-4 text-lg font-semibold text-foreground">Simple Numbers</h3>
        <div class="flex items-center justify-center gap-1">
          {#each [1, 2, 3, 4, 5] as page}
            <button
              onclick={() => (currentPage = page)}
              class="h-10 w-10 rounded-md border text-sm transition-colors {currentPage === page
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground'}"
            >
              {page}
            </button>
          {/each}
        </div>
      </div>

      <!-- Pagination with Info -->
      <div class="mb-8">
        <h3 class="mb-4 text-lg font-semibold text-foreground">With Item Info</h3>
        <div class="flex items-center justify-between">
          <p class="text-sm text-muted-foreground">
            Showing {(currentPage - 1) * 10 + 1} to {Math.min(currentPage * 10, 95)} of 95 results
          </p>
          <div class="flex items-center gap-2">
            <button
              onclick={() => currentPage > 1 && currentPage--}
              disabled={currentPage === 1}
              class="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-50"
            >
              Previous
            </button>
            <button
              onclick={() => currentPage < totalPages && currentPage++}
              disabled={currentPage === totalPages}
              class="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </section>
  {/if}

  <!-- Theme Selector -->
  {#if activeTab === 'theme'}
    <section class="mb-12">
      <h2 class="mb-6 text-2xl font-bold">Theme Selector</h2>

      <div class="grid grid-cols-2 gap-8 md:grid-cols-4">
        <!-- Position: Bottom -->
        <div>
          <h3 class="mb-4 text-sm font-medium text-foreground">Bottom</h3>
          <div class="flex h-32 items-center justify-center">
            <ThemeSelector
              position="bottom"
              onChange={(theme) => console.log('Theme changed to:', theme)}
            />
          </div>
        </div>

        <!-- Position: Top -->
        <div>
          <h3 class="mb-4 text-sm font-medium text-foreground">Top</h3>
          <div class="flex h-32 items-center justify-center">
            <ThemeSelector position="top" />
          </div>
        </div>

        <!-- Position: Left -->
        <div>
          <h3 class="mb-4 text-sm font-medium text-foreground">Left</h3>
          <div class="flex h-32 items-center justify-center">
            <ThemeSelector position="left" />
          </div>
        </div>

        <!-- Position: Right -->
        <div>
          <h3 class="mb-4 text-sm font-medium text-foreground">Right</h3>
          <div class="flex h-32 items-center justify-center">
            <ThemeSelector position="right" />
          </div>
        </div>

        <!-- Position: Bottom Right -->
        <div>
          <h3 class="mb-4 text-sm font-medium text-foreground">Bottom Right</h3>
          <div class="flex h-32 items-center justify-center">
            <ThemeSelector position="bottomRight" />
          </div>
        </div>

        <!-- Position: Bottom Left -->
        <div>
          <h3 class="mb-4 text-sm font-medium text-foreground">Bottom Left</h3>
          <div class="flex h-32 items-center justify-center">
            <ThemeSelector position="bottomLeft" />
          </div>
        </div>

        <!-- Position: Top Right -->
        <div>
          <h3 class="mb-4 text-sm font-medium text-foreground">Top Right</h3>
          <div class="flex h-32 items-center justify-center">
            <ThemeSelector position="topRight" />
          </div>
        </div>

        <!-- Position: Top Left -->
        <div>
          <h3 class="mb-4 text-sm font-medium text-foreground">Top Left</h3>
          <div class="flex h-32 items-center justify-center">
            <ThemeSelector position="topLeft" />
          </div>
        </div>
      </div>
    </section>
  {/if}
</div>

<!-- Toast Container (rendered at fixed position) -->
<ToastContainer bind:this={toastContainer} position={toastPosition} />
