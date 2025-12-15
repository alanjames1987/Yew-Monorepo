<script lang="ts">
  // Mock data for search result items
  const searchResults = [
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
    },
    {
      title: 'Design System Updates - Slack Thread',
      body: 'The new design system is live! Check out the updated components in Figma. We\'ve added dark mode support and improved accessibility across all components.',
      url: 'slack.com/archives/C12345/p1234567890',
      icon: '💬',
      source: 'Slack'
    }
  ]
</script>

<div class="max-w-4xl mx-auto p-6">

  <section class="mb-12">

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
</div>
