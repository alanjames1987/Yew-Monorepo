<script lang="ts">
import Sidebar from '$lib/components/Sidebar.svelte';
import SidebarToggle from '$lib/components/SidebarToggle.svelte';
import { Search } from 'lucide-svelte';

  // Types
  interface SearchResult {
    id: string;
    title: string;
    url: string;
    body: string;
    icon: string;
    source: string;
  }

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

  // State
  let searchQuery = $state('');
  let searchInput = $state('');
  let searchResults = $state<SearchResult[]>([]);
  let isLoading = $state(false);
  let hasSearched = $state(false);

  // Pagination state
  let currentPage = $state(1);
  let totalPages = 10; // Assumed, will come from API later

  // Fake search results data
  const allFakeResults: SearchResult[] = [
    {
      id: '1',
      title: 'Meeting Tomorrow at 2pm',
      body: "Hey team, just a reminder about our meeting tomorrow at 2pm. We'll be discussing the Q4 roadmap and reviewing the latest sprint results. Please come prepared with your updates.",
      url: 'gmail.com/mail/u/0/#inbox/abc123',
      icon: '📧',
      source: 'Gmail',
    },
    {
      id: '2',
      title: 'Project Documentation - Getting Started',
      body: 'This guide will help you get started with the project. It covers installation, configuration, and basic usage patterns. Make sure to read through the prerequisites section before beginning.',
      url: 'drive.google.com/file/d/xyz789',
      icon: '📄',
      source: 'Google Drive',
    },
    {
      id: '3',
      title: 'Design System Updates - Slack Thread',
      body: "The new design system is live! Check out the updated components in Figma. We've added dark mode support and improved accessibility across all components.",
      url: 'slack.com/archives/C12345/p1234567890',
      icon: '💬',
      source: 'Slack',
    },
    {
      id: '4',
      title: 'Budget Review Q4 2024',
      body: 'Quarterly budget review showing increased revenue from new product launches. Marketing spend ROI improved by 45%. Looking forward to continued growth in Q1 2025.',
      url: 'drive.google.com/file/d/budget2024',
      icon: '📊',
      source: 'Google Drive',
    },
    {
      id: '5',
      title: 'Team Lunch Today at Noon',
      body: 'Quick reminder that we have our team lunch today at noon. Meet at the front lobby. Looking forward to seeing everyone there!',
      url: 'gmail.com/mail/u/0/#inbox/lunch123',
      icon: '📧',
      source: 'Gmail',
    },
    {
      id: '6',
      title: 'API Integration Guide',
      body: 'Complete guide for integrating with our REST API. Includes authentication, rate limiting, and best practices for handling responses.',
      url: 'docs.example.com/api-guide',
      icon: '📚',
      source: 'Documentation',
    },
    {
      id: '7',
      title: 'Sprint Retrospective Notes',
      body: 'Notes from our last sprint retrospective. Key takeaways include improved communication and faster deployment cycles.',
      url: 'slack.com/archives/C67890/p9876543210',
      icon: '💬',
      source: 'Slack',
    },
  ];

  // Read query parameter on mount
  function readQueryParam() {
    const urlParams = new URLSearchParams(window.location.search);
    const query = urlParams.get('q') || '';
    if (query) {
      searchInput = query;
      searchQuery = query;
      handleSearch();
    }
  }

  // Filter fake results based on query
  function filterFakeResults(query: string) {
    const lowerQuery = query.toLowerCase();
    searchResults = allFakeResults.filter(
      (result) =>
        result.title.toLowerCase().includes(lowerQuery) ||
        result.body.toLowerCase().includes(lowerQuery) ||
        result.source.toLowerCase().includes(lowerQuery)
    );
  }

  // Handle search
  async function handleSearch() {
    if (!searchInput.trim()) return;

    // Set loading and searched states
    isLoading = true;
    hasSearched = true;
    currentPage = 1; // Reset to page 1 on new search

    // Update URL
    const url = new URL(window.location.href);
    url.searchParams.set('q', searchInput);
    window.history.pushState({}, '', url);
    searchQuery = searchInput;

    try {
      // Simulate API delay
      await new Promise((resolve) => setTimeout(resolve, 1500));

      // TODO: Replace with actual API call
      // const response = await fetch(`/api/search?q=${encodeURIComponent(searchInput)}`);
      // const data = await response.json();
      // searchResults = data.results;
      // totalPages = data.totalPages;

      // Filter fake results
      filterFakeResults(searchInput);
    } finally {
      isLoading = false;
    }
  }

  // Handle Enter key
  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      handleSearch();
    }
  }

  // Handle page change
  function handlePageChange(newPage: number) {
    currentPage = newPage;

    // TODO: Fetch new page of results from API
    // const response = await fetch(`/api/search?q=${encodeURIComponent(searchQuery)}&page=${newPage}`);
    // const data = await response.json();
    // searchResults = data.results;

    // For now, just log the page change
    console.log('Page changed to:', newPage);

    // Scroll to top of results
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Lifecycle - read query on mount
  $effect(() => {
    readQueryParam();
  });
</script>

<SidebarToggle onClick={() => (sidebarOpen = true)} />
<Sidebar isOpen={sidebarOpen} onClose={() => (sidebarOpen = false)} {currentPath} />

<div class="min-h-screen bg-background">
  {#if !hasSearched}
    <!-- Initial State: Centered Search -->
    <div class="flex min-h-screen items-center justify-center px-4">
      <div class="w-full max-w-2xl">
        <!-- Title -->
        <h1
          class="mb-8 text-center text-4xl font-bold tracking-tight text-foreground md:text-5xl"
        >
          Yew Search
        </h1>

        <!-- Search Bar -->
        <div class="flex gap-0">
          <input
            type="search"
            bind:value={searchInput}
            onkeydown={handleKeydown}
            placeholder="Search..."
            aria-label="Search query"
            class="flex-1 rounded-l-lg border border-r-0 border-input bg-background px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-transparent focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <button
            onclick={handleSearch}
            aria-label="Search"
            class="flex items-center justify-center rounded-r-lg bg-primary px-6 py-3 text-xl text-primary-foreground transition-colors hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <Search />
          </button>
        </div>
      </div>
    </div>
  {:else}
    <!-- Results State: Top Search + Results -->
    <div class="mx-auto max-w-4xl p-6 text-foreground">
      <!-- Search Bar at Top -->
      <div class="mb-8 flex gap-0">
        <input
          type="search"
          bind:value={searchInput}
          onkeydown={handleKeydown}
          placeholder="Search..."
          aria-label="Search query"
          class="flex-1 rounded-l-lg border border-r-0 border-input bg-background px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-transparent focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <button
          onclick={handleSearch}
          aria-label="Search"
          class="flex items-center justify-center rounded-r-lg bg-primary px-6 py-3 text-xl text-primary-foreground transition-colors hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <Search />
        </button>
      </div>

      <!-- Loading State: Skeleton Loaders -->
      {#if isLoading}
        <div class="space-y-6" aria-busy="true" aria-live="polite">
          {#each Array(3) as _, i}
            <div class="animate-pulse">
              <!-- Title skeleton -->
              <div class="mb-1 h-6 w-3/4 rounded bg-muted"></div>
              <!-- URL skeleton -->
              <div class="mb-2 h-4 w-1/2 rounded bg-muted"></div>
              <!-- Body skeleton lines -->
              <div class="mb-1 h-4 w-full rounded bg-muted"></div>
              <div class="mb-2 h-4 w-5/6 rounded bg-muted"></div>
              <!-- Source skeleton -->
              <div class="h-4 w-1/4 rounded bg-muted"></div>
            </div>
          {/each}
        </div>

        <!-- No Results -->
      {:else if searchResults.length === 0}
        <div class="py-12 text-center">
          <p class="text-lg text-muted-foreground">
            No results found for "<span class="text-foreground"
              >{searchQuery}</span
            >"
          </p>
          <p class="mt-2 text-sm text-muted-foreground">
            Try different keywords
          </p>
        </div>

        <!-- Results -->
      {:else}
        <div class="space-y-6">
          {#each searchResults as result (result.id)}
            <div class="group">
              <!-- Title (clickable) -->
              <a
                href={`#${result.url}`}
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

        <!-- Pagination -->
        {#if searchResults.length > 0}
          <div class="mt-8 flex items-center justify-center gap-2">
            <button
              onclick={() => currentPage > 1 && handlePageChange(currentPage - 1)}
              disabled={currentPage === 1}
              class="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-50"
            >
              Previous
            </button>

            {#each Array(totalPages) as _, i}
              {#if i + 1 === 1 || i + 1 === totalPages || (i + 1 >= currentPage - 1 && i + 1 <= currentPage + 1)}
                <button
                  onclick={() => handlePageChange(i + 1)}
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
              onclick={() => currentPage < totalPages && handlePageChange(currentPage + 1)}
              disabled={currentPage === totalPages}
              class="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
            </button>
          </div>
        {/if}
      {/if}
    </div>
  {/if}
</div>
