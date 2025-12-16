<script lang="ts">

  // Mock data for search result items
  let searchResults = $state([
    {
      title: 'Meeting Tomorrow at 2pm',
      body: 'Hey team, just a reminder about our meeting tomorrow at 2pm. We\'ll be discussing the Q4 roadmap and reviewing the latest sprint results. Please come prepared with your updates.',
      url: 'gmail.com/mail/u/0/#inbox/abc123',
      icon: '📧',
      source: 'Gmail'
    },
    {
      title: 'Project Documentation - Getting Started',
      body: 'This guide will help you get started with the project. It covers installation, configuration, and basic usage patterns. Make sure to read through the prerequisites section before beginning.',
      url: 'drive.google.com/file/d/xyz789',
      icon: '📄',
      source: 'Google Drive'
    }
  ])

  setTimeout(() => {

    searchResults.push({
      title: 'Design System Updates - Slack Thread',
      body: 'The new design system is live! Check out the updated components in Figma. We\'ve added dark mode support and improved accessibility across all components.',
      url: 'slack.com/archives/C12345/p1234567890',
      icon: '💬',
      source: 'Slack'
    })

    // searchResults = searchResults;

  }, 3000)

  // $inspect(searchResults)

  import ThemeSelector from '$lib/components/ThemeSelector.svelte'

</script>

<div class="max-w-4xl mx-auto p-6 bg-background text-foreground min-h-screen">

  <!-- Search Result Items -->
  <section class="mb-12">
    <h2 class="text-2xl font-bold mb-6">Search Result Items</h2>
    <div class="space-y-6">
      {#each searchResults as result}
        <!-- Search Result Item -->
        <div class="group">
          <!-- Title (clickable) -->
          <a
            href={`#/search?q=${encodeURIComponent(result.title)}`}
            class="text-xl text-primary hover:underline visited:text-primary/70 cursor-pointer block mb-1"
          >
            {result.title}
          </a>

          <!-- URL -->
          <div class="text-sm text-muted-foreground mb-2">
            {result.url}
          </div>

          <!-- Body/Snippet -->
          <p class="text-sm text-foreground leading-relaxed mb-2">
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

  <!-- Buttons -->
  <section class="mb-12">
    <h2 class="text-2xl font-bold mb-6">Buttons</h2>
    <div class="flex flex-wrap gap-4">
      <!-- Primary Button -->
      <button class="px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors">
        Primary Button
      </button>

      <!-- Secondary Button -->
      <button class="px-4 py-2 bg-secondary text-secondary-foreground rounded-md hover:bg-secondary/80 transition-colors">
        Secondary Button
      </button>

      <!-- Outline Button -->
      <button class="px-4 py-2 border border-input bg-background text-foreground rounded-md hover:bg-accent hover:text-accent-foreground transition-colors">
        Outline Button
      </button>

      <!-- Destructive Button -->
      <button class="px-4 py-2 bg-destructive text-destructive-foreground rounded-md hover:bg-destructive/90 transition-colors">
        Delete
      </button>

      <!-- Disabled Button -->
      <button class="px-4 py-2 bg-muted text-muted-foreground rounded-md cursor-not-allowed" disabled>
        Disabled
      </button>

      <!-- Small Button -->
      <button class="px-3 py-1 text-sm bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors">
        Small Button
      </button>

      <!-- Large Button -->
      <button class="px-6 py-3 text-lg bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors">
        Large Button
      </button>
    </div>
  </section>

  <!-- Input Fields -->
  <section class="mb-12">
    <h2 class="text-2xl font-bold mb-6">Input Fields</h2>
    <div class="space-y-4 max-w-md">
      <!-- Text Input -->
      <div>
        <label class="block text-sm font-medium text-foreground mb-1">Text Input</label>
        <input
          type="text"
          placeholder="Enter text..."
          class="w-full px-3 py-2 bg-background text-foreground border border-input rounded-md focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent"
        />
      </div>

      <!-- Email Input -->
      <div>
        <label class="block text-sm font-medium text-foreground mb-1">Email Input</label>
        <input
          type="email"
          placeholder="you@example.com"
          class="w-full px-3 py-2 bg-background text-foreground border border-input rounded-md focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent"
        />
      </div>

      <!-- Password Input -->
      <div>
        <label class="block text-sm font-medium text-foreground mb-1">Password Input</label>
        <input
          type="password"
          placeholder="••••••••"
          class="w-full px-3 py-2 bg-background text-foreground border border-input rounded-md focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent"
        />
      </div>

      <!-- Search Input -->
      <div>
        <label class="block text-sm font-medium text-foreground mb-1">Search Input</label>
        <input
          type="search"
          placeholder="Search..."
          class="w-full px-3 py-2 bg-background text-foreground border border-input rounded-md focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent"
        />
      </div>

      <!-- Textarea -->
      <div>
        <label class="block text-sm font-medium text-foreground mb-1">Textarea</label>
        <textarea
          placeholder="Enter longer text..."
          rows="4"
          class="w-full px-3 py-2 bg-background text-foreground border border-input rounded-md focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent"
        ></textarea>
      </div>

      <!-- Input with Error -->
      <div>
        <label class="block text-sm font-medium text-foreground mb-1">Input with Error</label>
        <input
          type="text"
          placeholder="Enter text..."
          class="w-full px-3 py-2 bg-background text-foreground border border-destructive rounded-md focus:outline-none focus:ring-2 focus:ring-destructive focus:border-transparent"
        />
        <p class="mt-1 text-sm text-destructive">This field is required</p>
      </div>
    </div>
  </section>

  <!-- Cards -->
  <section class="mb-12">
    <h2 class="text-2xl font-bold mb-6">Cards</h2>
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      <!-- Basic Card -->
      <div class="bg-card text-card-foreground border border-border rounded-lg p-6 hover:shadow-lg transition-shadow">
        <h3 class="text-lg font-semibold mb-2">Card Title</h3>
        <p class="text-muted-foreground text-sm mb-4">This is a basic card with some content inside it.</p>
        <button class="px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors text-sm">
          Action
        </button>
      </div>

      <!-- Card with Badge -->
      <div class="bg-card text-card-foreground border border-border rounded-lg p-6 hover:shadow-lg transition-shadow">
        <div class="flex items-start justify-between mb-2">
          <h3 class="text-lg font-semibold">Gmail Integration</h3>
          <span class="px-2 py-1 text-xs font-medium bg-primary/10 text-primary rounded-full">Active</span>
        </div>
        <p class="text-muted-foreground text-sm mb-4">Connected 2 days ago. Last sync: 5 minutes ago.</p>
        <div class="flex gap-2">
          <button class="px-3 py-1 text-sm border border-input bg-background hover:bg-accent hover:text-accent-foreground rounded-md transition-colors">
            Pause
          </button>
          <button class="px-3 py-1 text-sm text-destructive hover:text-destructive/90 transition-colors">
            Delete
          </button>
        </div>
      </div>

      <!-- Card with Icon -->
      <div class="bg-card text-card-foreground border border-border rounded-lg p-6 hover:shadow-lg transition-shadow">
        <div class="flex items-center gap-3 mb-2">
          <span class="text-2xl">📧</span>
          <h3 class="text-lg font-semibold">Email Search</h3>
        </div>
        <p class="text-muted-foreground text-sm mb-4">Search through all your email messages across accounts.</p>
        <button class="px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors text-sm w-full">
          Search Emails
        </button>
      </div>
    </div>
  </section>

  <!-- Badges & Tags -->
  <section class="mb-12">
    <h2 class="text-2xl font-bold mb-6">Badges & Tags</h2>
    <div class="flex flex-wrap gap-3">
      <span class="px-3 py-1 text-sm font-medium bg-primary/10 text-primary rounded-full border border-primary/20">Info</span>
      <span class="px-3 py-1 text-sm font-medium bg-primary/20 text-primary rounded-full border border-primary/30">Success</span>
      <span class="px-3 py-1 text-sm font-medium bg-accent text-accent-foreground rounded-full border border-border">Warning</span>
      <span class="px-3 py-1 text-sm font-medium bg-destructive/10 text-destructive rounded-full border border-destructive/20">Error</span>
      <span class="px-3 py-1 text-sm font-medium bg-muted text-muted-foreground rounded-full border border-border">Default</span>
      <span class="px-3 py-1 text-sm font-medium bg-secondary text-secondary-foreground rounded-full border border-border">Active</span>
      <span class="px-3 py-1 text-sm font-medium bg-muted/50 text-muted-foreground rounded-full border border-border">Inactive</span>
    </div>
  </section>

  <!-- Loading States -->
  <section class="mb-12">
    <h2 class="text-2xl font-bold mb-6">Loading States</h2>
    <div class="space-y-6">
      <!-- Spinner -->
      <div>
        <h3 class="text-sm font-medium text-foreground mb-2">Spinner</h3>
        <div class="flex items-center gap-4">
          <div class="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
          <div class="w-6 h-6 border-4 border-foreground border-t-transparent rounded-full animate-spin"></div>
          <div class="w-4 h-4 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
        </div>
      </div>

      <!-- Loading Button -->
      <div>
        <h3 class="text-sm font-medium text-foreground mb-2">Loading Button</h3>
        <button class="px-4 py-2 bg-primary text-primary-foreground rounded-md flex items-center gap-2 cursor-not-allowed opacity-75">
          <div class="w-4 h-4 border-2 border-primary-foreground border-t-transparent rounded-full animate-spin"></div>
          Loading...
        </button>
      </div>

      <!-- Skeleton Loading -->
      <div>
        <h3 class="text-sm font-medium text-foreground mb-2">Skeleton Loading</h3>
        <div class="border border-border rounded-lg p-6 space-y-3 max-w-md">
          <div class="h-6 bg-muted rounded animate-pulse"></div>
          <div class="h-4 bg-muted rounded animate-pulse w-3/4"></div>
          <div class="h-4 bg-muted rounded animate-pulse w-1/2"></div>
        </div>
      </div>
    </div>
  </section>

  <!-- Alerts & Messages -->
  <section class="mb-12">
    <h2 class="text-2xl font-bold mb-6">Alerts & Messages</h2>
    <div class="space-y-4 max-w-2xl">
      <!-- Success Alert -->
      <div class="px-4 py-3 bg-primary/10 border border-primary/20 rounded-lg flex items-start gap-3">
        <span class="text-primary text-xl">✓</span>
        <div>
          <h4 class="font-medium text-primary">Success!</h4>
          <p class="text-sm text-primary/90">Your integration has been connected successfully.</p>
        </div>
      </div>

      <!-- Error Alert -->
      <div class="px-4 py-3 bg-destructive/10 border border-destructive/20 rounded-lg flex items-start gap-3">
        <span class="text-destructive text-xl">✕</span>
        <div>
          <h4 class="font-medium text-destructive">Error</h4>
          <p class="text-sm text-destructive/90">Failed to connect to the server. Please try again.</p>
        </div>
      </div>

      <!-- Warning Alert -->
      <div class="px-4 py-3 bg-accent border border-border rounded-lg flex items-start gap-3">
        <span class="text-accent-foreground text-xl">⚠</span>
        <div>
          <h4 class="font-medium text-accent-foreground">Warning</h4>
          <p class="text-sm text-accent-foreground/90">Your session will expire in 5 minutes.</p>
        </div>
      </div>

      <!-- Info Alert -->
      <div class="px-4 py-3 bg-muted border border-border rounded-lg flex items-start gap-3">
        <span class="text-foreground text-xl">ℹ</span>
        <div>
          <h4 class="font-medium text-foreground">Info</h4>
          <p class="text-sm text-muted-foreground">New features are available in this version.</p>
        </div>
      </div>
    </div>
  </section>

  <!-- Theme Selector -->
  <section class="mb-12">
    <h2 class="text-2xl font-bold mb-6">Theme Selector</h2>

    <div class="grid grid-cols-2 md:grid-cols-4 gap-8">

      <!-- Position: Bottom -->
      <div>
        <h3 class="text-sm font-medium text-foreground mb-4">Bottom</h3>
        <div class="flex justify-center items-center h-32">
          <ThemeSelector position="bottom" onChange={(theme) => console.log('Theme changed to:', theme)} />
        </div>
      </div>

      <!-- Position: Top -->
      <div>
        <h3 class="text-sm font-medium text-foreground mb-4">Top</h3>
        <div class="flex justify-center items-center h-32">
          <ThemeSelector position="top" />
        </div>
      </div>

      <!-- Position: Left -->
      <div>
        <h3 class="text-sm font-medium text-foreground mb-4">Left</h3>
        <div class="flex justify-center items-center h-32">
          <ThemeSelector position="left" />
        </div>
      </div>

      <!-- Position: Right -->
      <div>
        <h3 class="text-sm font-medium text-foreground mb-4">Right</h3>
        <div class="flex justify-center items-center h-32">
          <ThemeSelector position="right" />
        </div>
      </div>

      <!-- Position: Bottom Right -->
      <div>
        <h3 class="text-sm font-medium text-foreground mb-4">Bottom Right</h3>
        <div class="flex justify-center items-center h-32">
          <ThemeSelector position="bottomRight" />
        </div>
      </div>

      <!-- Position: Bottom Left -->
      <div>
        <h3 class="text-sm font-medium text-foreground mb-4">Bottom Left</h3>
        <div class="flex justify-center items-center h-32">
          <ThemeSelector position="bottomLeft" />
        </div>
      </div>

      <!-- Position: Top Right -->
      <div>
        <h3 class="text-sm font-medium text-foreground mb-4">Top Right</h3>
        <div class="flex justify-center items-center h-32">
          <ThemeSelector position="topRight" />
        </div>
      </div>

      <!-- Position: Top Left -->
      <div>
        <h3 class="text-sm font-medium text-foreground mb-4">Top Left</h3>
        <div class="flex justify-center items-center h-32">
          <ThemeSelector position="topLeft" />
        </div>
      </div>

    </div>
  </section>

</div>
