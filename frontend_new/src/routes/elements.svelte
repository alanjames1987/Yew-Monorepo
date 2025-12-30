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
  type ToastPosition =
    | 'top-left'
    | 'top'
    | 'top-right'
    | 'bottom-left'
    | 'bottom'
    | 'bottom-right';
  let toastPosition = $state<ToastPosition>('top-right');
  let toastContainer: any;

  // Pagination state
  let currentPage = $state(1);
  let totalPages = 10;

  // shadcn-svelte demo state
  let shadcnInputValue = $state('shadcn input');
</script>

<SidebarToggle onClick={() => (sidebarOpen = true)} />
<Sidebar
  isOpen={sidebarOpen}
  onClose={() => (sidebarOpen = false)}
  {currentPath}
/>

<div class="bg-background text-foreground mx-auto min-h-screen max-w-4xl p-6">
  <!-- Tabs -->
  <nav class="border-border mb-8 border-b">
    <div class="flex flex-wrap gap-6">
      {#each tabs as tab}
        <button
          onclick={() => (activeTab = tab.id)}
          class="pb-3 text-sm font-medium transition-colors
            {activeTab === tab.id
            ? 'border-primary text-primary border-b-2'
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
              class="text-primary visited:text-primary/70 mb-1 block cursor-pointer text-xl hover:underline"
            >
              {result.title}
            </a>

            <!-- URL -->
            <div class="text-muted-foreground mb-2 text-sm">
              {result.url}
            </div>

            <!-- Body/Snippet -->
            <p class="text-foreground mb-2 text-sm leading-relaxed">
              {result.body}
            </p>

            <!-- Source line with icon and name -->
            <div class="flex items-center gap-2">
              <span class="text-muted-foreground text-sm">Source:</span>
              <span class="text-muted-foreground text-sm">{result.icon}</span>
              <span class="text-muted-foreground text-sm">{result.source}</span>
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
          class="bg-primary text-primary-foreground hover:bg-primary/90 rounded-md px-4 py-2 transition-colors"
        >
          Primary Button
        </button>

        <!-- Secondary Button -->
        <button
          class="bg-secondary text-secondary-foreground hover:bg-secondary/80 rounded-md px-4 py-2 transition-colors"
        >
          Secondary Button
        </button>

        <!-- Outline Button -->
        <button
          class="border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground rounded-md border px-4 py-2 transition-colors"
        >
          Outline Button
        </button>

        <!-- Destructive Button -->
        <button
          class="bg-destructive text-destructive-foreground hover:bg-destructive/90 rounded-md px-4 py-2 transition-colors"
        >
          Delete
        </button>

        <!-- Disabled Button -->
        <button
          class="bg-muted text-muted-foreground cursor-not-allowed rounded-md px-4 py-2"
          disabled
        >
          Disabled
        </button>

        <!-- Small Button -->
        <button
          class="bg-primary text-primary-foreground hover:bg-primary/90 rounded-md px-3 py-1 text-sm transition-colors"
        >
          Small Button
        </button>

        <!-- Large Button -->
        <button
          class="bg-primary text-primary-foreground hover:bg-primary/90 rounded-md px-6 py-3 text-lg transition-colors"
        >
          Large Button
        </button>
      </div>

      <div class="border-border bg-card mt-8 space-y-4 rounded-lg border p-4">
        <h3 class="text-lg font-semibold">shadcn-svelte Buttons</h3>
        <p class="text-muted-foreground text-sm">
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
            class="text-foreground mb-1 block text-sm font-medium"
            >Text Input</label
          >
          <input
            id="text-input"
            type="text"
            placeholder="Enter text..."
            class="border-input bg-background text-foreground focus:ring-ring w-full rounded-md border px-3 py-2 focus:border-transparent focus:ring-2 focus:outline-none"
          />
        </div>

        <!-- Email Input -->
        <div>
          <label
            for="email-input"
            class="text-foreground mb-1 block text-sm font-medium"
            >Email Input</label
          >
          <input
            id="email-input"
            type="email"
            placeholder="you@example.com"
            class="border-input bg-background text-foreground focus:ring-ring w-full rounded-md border px-3 py-2 focus:border-transparent focus:ring-2 focus:outline-none"
          />
        </div>

        <!-- Password Input -->
        <div>
          <label
            for="password-input"
            class="text-foreground mb-1 block text-sm font-medium"
            >Password Input</label
          >
          <input
            id="password-input"
            type="password"
            placeholder="••••••••"
            class="border-input bg-background text-foreground focus:ring-ring w-full rounded-md border px-3 py-2 focus:border-transparent focus:ring-2 focus:outline-none"
          />
        </div>

        <!-- Search Input -->
        <div>
          <label
            for="search-input"
            class="text-foreground mb-1 block text-sm font-medium"
            >Search Input</label
          >
          <input
            id="search-input"
            type="search"
            placeholder="Search..."
            class="border-input bg-background text-foreground focus:ring-ring w-full rounded-md border px-3 py-2 focus:border-transparent focus:ring-2 focus:outline-none"
          />
        </div>

        <!-- Textarea -->
        <div>
          <label
            for="textarea-input"
            class="text-foreground mb-1 block text-sm font-medium"
            >Textarea</label
          >
          <textarea
            id="textarea-input"
            placeholder="Enter longer text..."
            rows="4"
            class="border-input bg-background text-foreground focus:ring-ring w-full rounded-md border px-3 py-2 focus:border-transparent focus:ring-2 focus:outline-none"
          ></textarea>
        </div>

        <!-- Input with Error -->
        <div>
          <label
            for="error-input"
            class="text-foreground mb-1 block text-sm font-medium"
            >Input with Error</label
          >
          <input
            id="error-input"
            type="text"
            placeholder="Enter text..."
            class="border-destructive bg-background text-foreground focus:ring-destructive w-full rounded-md border px-3 py-2 focus:border-transparent focus:ring-2 focus:outline-none"
          />
          <p class="text-destructive mt-1 text-sm">This field is required</p>
        </div>
      </div>

      <div class="border-border bg-card mt-8 space-y-4 rounded-lg border p-4">
        <h3 class="text-lg font-semibold">shadcn-svelte Inputs</h3>
        <p class="text-muted-foreground text-sm">
          Generated via the shadcn-svelte CLI (default and file variants).
        </p>
        <div class="grid gap-4 md:grid-cols-2">
          <div class="space-y-2">
            <Input
              placeholder="shadcn input"
              bind:value={shadcnInputValue}
              aria-label="shadcn input"
            />
            <p class="text-muted-foreground text-sm">
              Value: <span class="text-foreground">{shadcnInputValue}</span>
            </p>
          </div>
          <div class="space-y-2">
            <Input type="file" aria-label="Upload file" />
            <p class="text-muted-foreground text-sm">File input styling</p>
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
          class="border-border bg-card text-card-foreground rounded-lg border p-6 transition-shadow hover:shadow-lg"
        >
          <h3 class="mb-2 text-lg font-semibold">Card Title</h3>
          <p class="text-muted-foreground mb-4 text-sm">
            This is a basic card with some content inside it.
          </p>
          <button
            class="bg-primary text-primary-foreground hover:bg-primary/90 rounded-md px-4 py-2 text-sm transition-colors"
          >
            Action
          </button>
        </div>

        <!-- Card with Badge -->
        <div
          class="border-border bg-card text-card-foreground rounded-lg border p-6 transition-shadow hover:shadow-lg"
        >
          <div class="mb-2 flex items-start justify-between">
            <h3 class="text-lg font-semibold">Gmail Integration</h3>
            <span
              class="bg-primary/10 text-primary rounded-full px-2 py-1 text-xs font-medium"
              >Active</span
            >
          </div>
          <p class="text-muted-foreground mb-4 text-sm">
            Connected 2 days ago. Last sync: 5 minutes ago.
          </p>
          <div class="flex gap-2">
            <button
              class="border-input bg-background hover:bg-accent hover:text-accent-foreground rounded-md border px-3 py-1 text-sm transition-colors"
            >
              Pause
            </button>
            <button
              class="text-destructive hover:text-destructive/90 px-3 py-1 text-sm transition-colors"
            >
              Delete
            </button>
          </div>
        </div>

        <!-- Card with Icon -->
        <div
          class="border-border bg-card text-card-foreground rounded-lg border p-6 transition-shadow hover:shadow-lg"
        >
          <div class="mb-2 flex items-center gap-3">
            <span class="text-2xl">📧</span>
            <h3 class="text-lg font-semibold">Email Search</h3>
          </div>
          <p class="text-muted-foreground mb-4 text-sm">
            Search through all your email messages across accounts.
          </p>
          <button
            class="bg-primary text-primary-foreground hover:bg-primary/90 w-full rounded-md px-4 py-2 text-sm transition-colors"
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
          class="border-primary/20 bg-primary/10 text-primary rounded-full border px-3 py-1 text-sm font-medium"
          >Info</span
        >
        <span
          class="border-primary/30 bg-primary/20 text-primary rounded-full border px-3 py-1 text-sm font-medium"
          >Success</span
        >
        <span
          class="border-border bg-accent text-accent-foreground rounded-full border px-3 py-1 text-sm font-medium"
          >Warning</span
        >
        <span
          class="border-destructive/20 bg-destructive/10 text-destructive rounded-full border px-3 py-1 text-sm font-medium"
          >Error</span
        >
        <span
          class="border-border bg-muted text-muted-foreground rounded-full border px-3 py-1 text-sm font-medium"
          >Default</span
        >
        <span
          class="border-border bg-secondary text-secondary-foreground rounded-full border px-3 py-1 text-sm font-medium"
          >Active</span
        >
        <span
          class="border-border bg-muted/50 text-muted-foreground rounded-full border px-3 py-1 text-sm font-medium"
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
          <h3 class="text-foreground mb-2 text-sm font-medium">Spinner</h3>
          <div class="flex items-center gap-4">
            <div
              class="border-primary h-8 w-8 animate-spin rounded-full border-4 border-t-transparent"
            ></div>
            <div
              class="border-foreground h-6 w-6 animate-spin rounded-full border-4 border-t-transparent"
            ></div>
            <div
              class="border-primary h-4 w-4 animate-spin rounded-full border-4 border-t-transparent"
            ></div>
          </div>
        </div>

        <!-- Loading Button -->
        <div>
          <h3 class="text-foreground mb-2 text-sm font-medium">
            Loading Button
          </h3>
          <button
            class="bg-primary text-primary-foreground flex cursor-not-allowed items-center gap-2 rounded-md px-4 py-2 opacity-75"
          >
            <div
              class="border-primary-foreground h-4 w-4 animate-spin rounded-full border-2 border-t-transparent"
            ></div>
            Loading...
          </button>
        </div>

        <!-- Skeleton Loading -->
        <div>
          <h3 class="text-foreground mb-2 text-sm font-medium">
            Skeleton Loading
          </h3>
          <div class="border-border max-w-md space-y-3 rounded-lg border p-6">
            <div class="bg-muted h-6 animate-pulse rounded"></div>
            <div class="bg-muted h-4 w-3/4 animate-pulse rounded"></div>
            <div class="bg-muted h-4 w-1/2 animate-pulse rounded"></div>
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
          class="border-primary/20 bg-primary/10 flex items-start gap-3 rounded-lg border px-4 py-3"
        >
          <span class="text-primary text-xl">✓</span>
          <div>
            <h4 class="text-primary font-medium">Success!</h4>
            <p class="text-primary/90 text-sm">
              Your integration has been connected successfully.
            </p>
          </div>
        </div>

        <!-- Error Alert -->
        <div
          class="border-destructive/20 bg-destructive/10 flex items-start gap-3 rounded-lg border px-4 py-3"
        >
          <span class="text-destructive text-xl">✕</span>
          <div>
            <h4 class="text-destructive font-medium">Error</h4>
            <p class="text-destructive/90 text-sm">
              Failed to connect to the server. Please try again.
            </p>
          </div>
        </div>

        <!-- Warning Alert -->
        <div
          class="border-border bg-accent flex items-start gap-3 rounded-lg border px-4 py-3"
        >
          <span class="text-accent-foreground text-xl">⚠</span>
          <div>
            <h4 class="text-accent-foreground font-medium">Warning</h4>
            <p class="text-accent-foreground/90 text-sm">
              Your session will expire in 5 minutes.
            </p>
          </div>
        </div>

        <!-- Info Alert -->
        <div
          class="border-border bg-muted flex items-start gap-3 rounded-lg border px-4 py-3"
        >
          <span class="text-foreground text-xl">ℹ</span>
          <div>
            <h4 class="text-foreground font-medium">Info</h4>
            <p class="text-muted-foreground text-sm">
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
        <h3 class="text-foreground mb-4 text-lg font-semibold">Position</h3>
        <p class="text-muted-foreground mb-4 text-sm">
          Current position: <span class="text-foreground font-medium"
            >{toastPosition}</span
          >
        </p>
        <div class="flex flex-wrap gap-2">
          <button
            onclick={() => (toastPosition = 'top-left')}
            class="rounded-md border px-3 py-2 text-sm transition-colors {toastPosition ===
            'top-left'
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground'}"
          >
            Top Left
          </button>
          <button
            onclick={() => (toastPosition = 'top')}
            class="rounded-md border px-3 py-2 text-sm transition-colors {toastPosition ===
            'top'
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground'}"
          >
            Top
          </button>
          <button
            onclick={() => (toastPosition = 'top-right')}
            class="rounded-md border px-3 py-2 text-sm transition-colors {toastPosition ===
            'top-right'
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground'}"
          >
            Top Right
          </button>
          <button
            onclick={() => (toastPosition = 'bottom-left')}
            class="rounded-md border px-3 py-2 text-sm transition-colors {toastPosition ===
            'bottom-left'
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground'}"
          >
            Bottom Left
          </button>
          <button
            onclick={() => (toastPosition = 'bottom')}
            class="rounded-md border px-3 py-2 text-sm transition-colors {toastPosition ===
            'bottom'
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground'}"
          >
            Bottom
          </button>
          <button
            onclick={() => (toastPosition = 'bottom-right')}
            class="rounded-md border px-3 py-2 text-sm transition-colors {toastPosition ===
            'bottom-right'
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground'}"
          >
            Bottom Right
          </button>
        </div>
      </div>

      <!-- Toast Type Examples -->
      <div class="mb-8">
        <h3 class="text-foreground mb-4 text-lg font-semibold">Toast Types</h3>
        <p class="text-muted-foreground mb-4 text-sm">
          Click a button to show a toast notification.
        </p>
        <div class="flex flex-wrap gap-3">
          <button
            onclick={() =>
              toastContainer?.addToast(
                'Profile updated successfully!',
                'success',
              )}
            class="bg-primary text-primary-foreground hover:bg-primary/90 rounded-md px-4 py-2 text-sm transition-colors"
          >
            Show Success
          </button>
          <button
            onclick={() =>
              toastContainer?.addToast(
                'Failed to save changes. Please try again.',
                'error',
              )}
            class="bg-destructive text-destructive-foreground hover:bg-destructive/90 rounded-md px-4 py-2 text-sm transition-colors"
          >
            Show Error
          </button>
          <button
            onclick={() =>
              toastContainer?.addToast(
                'Your session will expire in 5 minutes.',
                'warning',
              )}
            class="border-border bg-accent text-accent-foreground hover:bg-accent/80 rounded-md border px-4 py-2 text-sm transition-colors"
          >
            Show Warning
          </button>
          <button
            onclick={() =>
              toastContainer?.addToast(
                'New features are available in this version.',
                'info',
              )}
            class="border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground rounded-md border px-4 py-2 text-sm transition-colors"
          >
            Show Info
          </button>
        </div>
      </div>

      <!-- Custom Duration -->
      <div class="mb-8">
        <h3 class="text-foreground mb-4 text-lg font-semibold">
          Custom Duration
        </h3>
        <p class="text-muted-foreground mb-4 text-sm">
          Create toasts with custom durations.
        </p>
        <div class="flex flex-wrap gap-3">
          <button
            onclick={() =>
              toastContainer?.addToast(
                'This toast will dismiss in 2 seconds.',
                'info',
                2000,
              )}
            class="border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground rounded-md border px-4 py-2 text-sm transition-colors"
          >
            2 Seconds
          </button>
          <button
            onclick={() =>
              toastContainer?.addToast(
                'This toast will dismiss in 10 seconds.',
                'info',
                10000,
              )}
            class="border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground rounded-md border px-4 py-2 text-sm transition-colors"
          >
            10 Seconds
          </button>
          <button
            onclick={() =>
              toastContainer?.addToast(
                'This toast stays forever (duration = 0).',
                'info',
                0,
              )}
            class="border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground rounded-md border px-4 py-2 text-sm transition-colors"
          >
            No Auto-Dismiss
          </button>
        </div>
      </div>

      <!-- Stack Demo -->
      <div class="mb-8">
        <h3 class="text-foreground mb-4 text-lg font-semibold">
          Stack Multiple Toasts
        </h3>
        <p class="text-muted-foreground mb-4 text-sm">
          Create multiple toasts to see how they stack.
        </p>
        <button
          onclick={() => {
            toastContainer?.addToast('First notification', 'info');
            setTimeout(
              () => toastContainer?.addToast('Second notification', 'success'),
              200,
            );
            setTimeout(
              () => toastContainer?.addToast('Third notification', 'warning'),
              400,
            );
            setTimeout(
              () => toastContainer?.addToast('Fourth notification', 'error'),
              600,
            );
          }}
          class="bg-primary text-primary-foreground hover:bg-primary/90 rounded-md px-4 py-2 text-sm transition-colors"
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
        <h3 class="text-foreground mb-4 text-lg font-semibold">
          Basic Pagination
        </h3>
        <div class="flex items-center justify-center gap-2">
          <button
            onclick={() => currentPage > 1 && currentPage--}
            disabled={currentPage === 1}
            class="border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground rounded-md border px-3 py-2 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50"
          >
            Previous
          </button>

          {#each Array(totalPages) as _, i}
            {#if i + 1 === 1 || i + 1 === totalPages || (i + 1 >= currentPage - 1 && i + 1 <= currentPage + 1)}
              <button
                onclick={() => (currentPage = i + 1)}
                class="rounded-md border px-3 py-2 text-sm transition-colors {currentPage ===
                i + 1
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground'}"
              >
                {i + 1}
              </button>
            {:else if i + 1 === currentPage - 2 || i + 1 === currentPage + 2}
              <span class="text-muted-foreground px-2">...</span>
            {/if}
          {/each}

          <button
            onclick={() => currentPage < totalPages && currentPage++}
            disabled={currentPage === totalPages}
            class="border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground rounded-md border px-3 py-2 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next
          </button>
        </div>
        <p class="text-muted-foreground mt-4 text-center text-sm">
          Page {currentPage} of {totalPages}
        </p>
      </div>

      <!-- Compact Pagination -->
      <div class="mb-8">
        <h3 class="text-foreground mb-4 text-lg font-semibold">
          Compact Pagination
        </h3>
        <div class="flex items-center justify-center gap-2">
          <button
            onclick={() => currentPage > 1 && currentPage--}
            disabled={currentPage === 1}
            class="border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground rounded-md border px-2 py-1 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50"
          >
            ‹
          </button>

          <span class="text-foreground px-3 text-sm">
            {currentPage} / {totalPages}
          </span>

          <button
            onclick={() => currentPage < totalPages && currentPage++}
            disabled={currentPage === totalPages}
            class="border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground rounded-md border px-2 py-1 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50"
          >
            ›
          </button>
        </div>
      </div>

      <!-- Simple Pagination (Just Numbers) -->
      <div class="mb-8">
        <h3 class="text-foreground mb-4 text-lg font-semibold">
          Simple Numbers
        </h3>
        <div class="flex items-center justify-center gap-1">
          {#each [1, 2, 3, 4, 5] as page}
            <button
              onclick={() => (currentPage = page)}
              class="h-10 w-10 rounded-md border text-sm transition-colors {currentPage ===
              page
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
        <h3 class="text-foreground mb-4 text-lg font-semibold">
          With Item Info
        </h3>
        <div class="flex items-center justify-between">
          <p class="text-muted-foreground text-sm">
            Showing {(currentPage - 1) * 10 + 1} to {Math.min(
              currentPage * 10,
              95,
            )} of 95 results
          </p>
          <div class="flex items-center gap-2">
            <button
              onclick={() => currentPage > 1 && currentPage--}
              disabled={currentPage === 1}
              class="border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground rounded-md border px-3 py-2 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50"
            >
              Previous
            </button>
            <button
              onclick={() => currentPage < totalPages && currentPage++}
              disabled={currentPage === totalPages}
              class="border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground rounded-md border px-3 py-2 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50"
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
          <h3 class="text-foreground mb-4 text-sm font-medium">Bottom</h3>
          <div class="flex h-32 items-center justify-center">
            <ThemeSelector
              position="bottom"
              onChange={(theme) => console.log('Theme changed to:', theme)}
            />
          </div>
        </div>

        <!-- Position: Top -->
        <div>
          <h3 class="text-foreground mb-4 text-sm font-medium">Top</h3>
          <div class="flex h-32 items-center justify-center">
            <ThemeSelector position="top" />
          </div>
        </div>

        <!-- Position: Left -->
        <div>
          <h3 class="text-foreground mb-4 text-sm font-medium">Left</h3>
          <div class="flex h-32 items-center justify-center">
            <ThemeSelector position="left" />
          </div>
        </div>

        <!-- Position: Right -->
        <div>
          <h3 class="text-foreground mb-4 text-sm font-medium">Right</h3>
          <div class="flex h-32 items-center justify-center">
            <ThemeSelector position="right" />
          </div>
        </div>

        <!-- Position: Bottom Right -->
        <div>
          <h3 class="text-foreground mb-4 text-sm font-medium">Bottom Right</h3>
          <div class="flex h-32 items-center justify-center">
            <ThemeSelector position="bottomRight" />
          </div>
        </div>

        <!-- Position: Bottom Left -->
        <div>
          <h3 class="text-foreground mb-4 text-sm font-medium">Bottom Left</h3>
          <div class="flex h-32 items-center justify-center">
            <ThemeSelector position="bottomLeft" />
          </div>
        </div>

        <!-- Position: Top Right -->
        <div>
          <h3 class="text-foreground mb-4 text-sm font-medium">Top Right</h3>
          <div class="flex h-32 items-center justify-center">
            <ThemeSelector position="topRight" />
          </div>
        </div>

        <!-- Position: Top Left -->
        <div>
          <h3 class="text-foreground mb-4 text-sm font-medium">Top Left</h3>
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
