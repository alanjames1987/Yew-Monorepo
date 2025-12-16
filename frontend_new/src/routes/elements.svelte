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

</script>

<div class="max-w-4xl mx-auto p-6">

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
            class="text-xl text-blue-600 hover:underline visited:text-purple-600 cursor-pointer block mb-1"
          >
            {result.title}
          </a>

          <!-- URL -->
          <div class="text-sm text-green-700 mb-2">
            {result.url}
          </div>

          <!-- Body/Snippet -->
          <p class="text-sm text-gray-700 leading-relaxed mb-2">
            {result.body}
          </p>

          <!-- Source line with icon and name -->
          <div class="flex items-center gap-2">
            <span class="text-sm text-gray-600">Source:</span>
            <span class="text-sm text-gray-600">{result.icon}</span>
            <span class="text-sm text-gray-600">{result.source}</span>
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
      <button class="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors">
        Primary Button
      </button>

      <!-- Secondary Button -->
      <button class="px-4 py-2 bg-gray-600 text-white rounded-md hover:bg-gray-700 transition-colors">
        Secondary Button
      </button>

      <!-- Outline Button -->
      <button class="px-4 py-2 border border-gray-300 text-gray-700 rounded-md hover:bg-gray-50 transition-colors">
        Outline Button
      </button>

      <!-- Destructive Button -->
      <button class="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 transition-colors">
        Delete
      </button>

      <!-- Disabled Button -->
      <button class="px-4 py-2 bg-gray-300 text-gray-500 rounded-md cursor-not-allowed" disabled>
        Disabled
      </button>

      <!-- Small Button -->
      <button class="px-3 py-1 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors">
        Small Button
      </button>

      <!-- Large Button -->
      <button class="px-6 py-3 text-lg bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors">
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
        <label class="block text-sm font-medium text-gray-700 mb-1">Text Input</label>
        <input
          type="text"
          placeholder="Enter text..."
          class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
        />
      </div>

      <!-- Email Input -->
      <div>
        <label class="block text-sm font-medium text-gray-700 mb-1">Email Input</label>
        <input
          type="email"
          placeholder="you@example.com"
          class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
        />
      </div>

      <!-- Password Input -->
      <div>
        <label class="block text-sm font-medium text-gray-700 mb-1">Password Input</label>
        <input
          type="password"
          placeholder="••••••••"
          class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
        />
      </div>

      <!-- Search Input -->
      <div>
        <label class="block text-sm font-medium text-gray-700 mb-1">Search Input</label>
        <input
          type="search"
          placeholder="Search..."
          class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
        />
      </div>

      <!-- Textarea -->
      <div>
        <label class="block text-sm font-medium text-gray-700 mb-1">Textarea</label>
        <textarea
          placeholder="Enter longer text..."
          rows="4"
          class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
        ></textarea>
      </div>

      <!-- Input with Error -->
      <div>
        <label class="block text-sm font-medium text-gray-700 mb-1">Input with Error</label>
        <input
          type="text"
          placeholder="Enter text..."
          class="w-full px-3 py-2 border border-red-500 rounded-md focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent"
        />
        <p class="mt-1 text-sm text-red-600">This field is required</p>
      </div>
    </div>
  </section>

  <!-- Cards -->
  <section class="mb-12">
    <h2 class="text-2xl font-bold mb-6">Cards</h2>
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      <!-- Basic Card -->
      <div class="border border-gray-200 rounded-lg p-6 hover:shadow-lg transition-shadow">
        <h3 class="text-lg font-semibold mb-2">Card Title</h3>
        <p class="text-gray-600 text-sm mb-4">This is a basic card with some content inside it.</p>
        <button class="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors text-sm">
          Action
        </button>
      </div>

      <!-- Card with Badge -->
      <div class="border border-gray-200 rounded-lg p-6 hover:shadow-lg transition-shadow">
        <div class="flex items-start justify-between mb-2">
          <h3 class="text-lg font-semibold">Gmail Integration</h3>
          <span class="px-2 py-1 text-xs font-medium bg-green-100 text-green-800 rounded-full">Active</span>
        </div>
        <p class="text-gray-600 text-sm mb-4">Connected 2 days ago. Last sync: 5 minutes ago.</p>
        <div class="flex gap-2">
          <button class="px-3 py-1 text-sm border border-gray-300 text-gray-700 rounded-md hover:bg-gray-50 transition-colors">
            Pause
          </button>
          <button class="px-3 py-1 text-sm text-red-600 hover:text-red-700 transition-colors">
            Delete
          </button>
        </div>
      </div>

      <!-- Card with Icon -->
      <div class="border border-gray-200 rounded-lg p-6 hover:shadow-lg transition-shadow">
        <div class="flex items-center gap-3 mb-2">
          <span class="text-2xl">📧</span>
          <h3 class="text-lg font-semibold">Email Search</h3>
        </div>
        <p class="text-gray-600 text-sm mb-4">Search through all your email messages across accounts.</p>
        <button class="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors text-sm w-full">
          Search Emails
        </button>
      </div>
    </div>
  </section>

  <!-- Badges & Tags -->
  <section class="mb-12">
    <h2 class="text-2xl font-bold mb-6">Badges & Tags</h2>
    <div class="flex flex-wrap gap-3">
      <span class="px-3 py-1 text-sm font-medium bg-blue-100 text-blue-800 rounded-full">Info</span>
      <span class="px-3 py-1 text-sm font-medium bg-green-100 text-green-800 rounded-full">Success</span>
      <span class="px-3 py-1 text-sm font-medium bg-yellow-100 text-yellow-800 rounded-full">Warning</span>
      <span class="px-3 py-1 text-sm font-medium bg-red-100 text-red-800 rounded-full">Error</span>
      <span class="px-3 py-1 text-sm font-medium bg-gray-100 text-gray-800 rounded-full">Default</span>
      <span class="px-3 py-1 text-sm font-medium bg-purple-100 text-purple-800 rounded-full">Active</span>
      <span class="px-3 py-1 text-sm font-medium bg-gray-200 text-gray-600 rounded-full">Inactive</span>
    </div>
  </section>

  <!-- Loading States -->
  <section class="mb-12">
    <h2 class="text-2xl font-bold mb-6">Loading States</h2>
    <div class="space-y-6">
      <!-- Spinner -->
      <div>
        <h3 class="text-sm font-medium text-gray-700 mb-2">Spinner</h3>
        <div class="flex items-center gap-4">
          <div class="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
          <div class="w-6 h-6 border-4 border-gray-600 border-t-transparent rounded-full animate-spin"></div>
          <div class="w-4 h-4 border-4 border-green-600 border-t-transparent rounded-full animate-spin"></div>
        </div>
      </div>

      <!-- Loading Button -->
      <div>
        <h3 class="text-sm font-medium text-gray-700 mb-2">Loading Button</h3>
        <button class="px-4 py-2 bg-blue-600 text-white rounded-md flex items-center gap-2 cursor-not-allowed opacity-75">
          <div class="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
          Loading...
        </button>
      </div>

      <!-- Skeleton Loading -->
      <div>
        <h3 class="text-sm font-medium text-gray-700 mb-2">Skeleton Loading</h3>
        <div class="border border-gray-200 rounded-lg p-6 space-y-3 max-w-md">
          <div class="h-6 bg-gray-200 rounded animate-pulse"></div>
          <div class="h-4 bg-gray-200 rounded animate-pulse w-3/4"></div>
          <div class="h-4 bg-gray-200 rounded animate-pulse w-1/2"></div>
        </div>
      </div>
    </div>
  </section>

  <!-- Alerts & Messages -->
  <section class="mb-12">
    <h2 class="text-2xl font-bold mb-6">Alerts & Messages</h2>
    <div class="space-y-4 max-w-2xl">
      <!-- Success Alert -->
      <div class="px-4 py-3 bg-green-50 border border-green-200 rounded-lg flex items-start gap-3">
        <span class="text-green-600 text-xl">✓</span>
        <div>
          <h4 class="font-medium text-green-800">Success!</h4>
          <p class="text-sm text-green-700">Your integration has been connected successfully.</p>
        </div>
      </div>

      <!-- Error Alert -->
      <div class="px-4 py-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3">
        <span class="text-red-600 text-xl">✕</span>
        <div>
          <h4 class="font-medium text-red-800">Error</h4>
          <p class="text-sm text-red-700">Failed to connect to the server. Please try again.</p>
        </div>
      </div>

      <!-- Warning Alert -->
      <div class="px-4 py-3 bg-yellow-50 border border-yellow-200 rounded-lg flex items-start gap-3">
        <span class="text-yellow-600 text-xl">⚠</span>
        <div>
          <h4 class="font-medium text-yellow-800">Warning</h4>
          <p class="text-sm text-yellow-700">Your session will expire in 5 minutes.</p>
        </div>
      </div>

      <!-- Info Alert -->
      <div class="px-4 py-3 bg-blue-50 border border-blue-200 rounded-lg flex items-start gap-3">
        <span class="text-blue-600 text-xl">ℹ</span>
        <div>
          <h4 class="font-medium text-blue-800">Info</h4>
          <p class="text-sm text-blue-700">New features are available in this version.</p>
        </div>
      </div>
    </div>
  </section>

</div>
