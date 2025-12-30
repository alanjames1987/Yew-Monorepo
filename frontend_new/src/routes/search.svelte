<script lang="ts">
  // @ts-nocheck - bits-ui pagination slot props type inference issue
  import { Search } from 'lucide-svelte';
  import { onMount } from 'svelte';

  import Sidebar from '$lib/components/Sidebar.svelte';
  import SidebarToggle from '$lib/components/SidebarToggle.svelte';
  import { Input } from '$lib/components/ui/input';
  import { Button } from '$lib/components/ui/button';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import {
    PaginationContent,
    PaginationEllipsis,
  } from '$lib/components/ui/pagination';

  // TODO: remove this once the API is connected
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

  // State
  let searchQuery = $state('');
  let searchInput = $state('');
  let searchResults = $state<SearchResult[]>([]);
  let isLoading = $state(false);
  let hasSearched = $state(false);

  // Pagination state
  let currentPage = $state(1);
  let totalPages = 1; // TODO: get this from the API later

  // handlers

  /**
   * handleSearchKeydown - Detects Enter key press in search input
   */
  function handleSearchKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      handleSearchClick();
    }
  }

  /**
   * handleSearchClick - Handles search button click and Enter key
   * Resets to page 1 and triggers new search
   */
  function handleSearchClick() {
    if (!searchInput.trim()) {
      return;
    }

    // Set search query and reset to first page
    searchQuery = searchInput;
    currentPage = 1;
    hasSearched = true;

    // Trigger search
    performSearch();
  }

  /**
   * handlePaginationClick - Handles pagination button clicks
   */
  function handlePaginationClick(newPage: number) {
    currentPage = newPage;
    performSearch();
  }

  // core logic

  /**
   * performSearch - Central function for all search operations
   * Handles URL updates, API calls, and result updates
   */
  async function performSearch() {
    // Update URL with current query and page
    const url = new URL(window.location.href);
    url.searchParams.set('q', searchQuery);

    if (currentPage > 1) {
      url.searchParams.set('page', currentPage.toString());
    } else {
      url.searchParams.delete('page');
    }

    window.history.pushState({}, '', url);

    // Set loading state
    isLoading = true;

    try {
      // Simulate API delay
      await new Promise((resolve) => setTimeout(resolve, 500));

      // TODO: Replace with actual API call
      // const response = await fetch(`/api/search?q=${encodeURIComponent(searchQuery)}&page=${currentPage}`);
      // const data = await response.json();
      // searchResults = data.results;
      // totalPages = data.totalPages;

      // Filter fake results (temporary until API is connected)
      const lowerQuery = searchQuery.toLowerCase();
      searchResults = allFakeResults.filter(
        (result) =>
          result.title.toLowerCase().includes(lowerQuery) ||
          result.body.toLowerCase().includes(lowerQuery) ||
          result.source.toLowerCase().includes(lowerQuery),
      );

      // Scroll to top of results
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      isLoading = false;
    }
  }

  // lifecycle

  onMount(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const query = urlParams.get('q') || '';
    const page = urlParams.get('page');

    // Set query from URL
    if (query) {
      searchInput = query;
      searchQuery = query;
      hasSearched = true;

      // Set page from URL if present
      if (page) {
        const pageNum = parseInt(page, 10);
        if (!isNaN(pageNum) && pageNum > 0) {
          currentPage = pageNum;
        }
      }

      // Trigger search with URL parameters
      performSearch();
    }
  });
</script>

<SidebarToggle onClick={() => (sidebarOpen = true)} />

<Sidebar isOpen={sidebarOpen} onClose={() => (sidebarOpen = false)} />

<div class="bg-background min-h-screen">
  {#if !hasSearched}
    <!-- Initial State: Centered Search -->
    <div class="flex min-h-screen items-center justify-center px-4">
      <div class="w-full max-w-2xl">
        <!-- Title -->
        <h1
          class="text-foreground mb-8 text-center text-4xl font-bold tracking-tight md:text-5xl"
        >
          Yew Search
        </h1>

        <!-- Search Bar -->
        <div class="flex gap-0">
          <Input
            type="search"
            bind:value={searchInput}
            onkeydown={handleSearchKeydown}
            placeholder="Search..."
            aria-label="Search query"
            class="flex-1 rounded-r-none border-r-0"
          />
          <Button
            onclick={handleSearchClick}
            aria-label="Search"
            class="rounded-l-none px-6"
          >
            <Search />
          </Button>
        </div>
      </div>
    </div>
  {:else}
    <!-- Results State: Top Search + Results -->
    <div class="text-foreground mx-auto max-w-4xl p-6">
      <!-- Search Bar at Top -->
      <div class="mb-8 flex gap-0">
        <Input
          type="search"
          bind:value={searchInput}
          onkeydown={handleSearchKeydown}
          placeholder="Search..."
          aria-label="Search query"
          class="flex-1 rounded-r-none border-r-0"
        />
        <Button
          onclick={handleSearchClick}
          aria-label="Search"
          class="rounded-l-none px-6"
        >
          <Search />
        </Button>
      </div>

      <!-- Loading State: Skeleton Loaders -->
      {#if isLoading}
        <div class="space-y-6" aria-busy="true" aria-live="polite">
          {#each Array(3) as _, i}
            <div class="space-y-2">
              <!-- Title skeleton -->
              <Skeleton class="h-6 w-3/4" />
              <!-- URL skeleton -->
              <Skeleton class="h-4 w-1/2" />
              <!-- Body skeleton lines -->
              <Skeleton class="h-4 w-full" />
              <Skeleton class="h-4 w-5/6" />
              <!-- Source skeleton -->
              <Skeleton class="h-4 w-1/4" />
            </div>
          {/each}
        </div>

        <!-- No Results -->
      {:else if searchResults.length === 0}
        <div class="py-12 text-center">
          <p class="text-muted-foreground text-lg">
            No results found for "<span class="text-foreground"
              >{searchQuery}</span
            >"
          </p>
          <p class="text-muted-foreground mt-2 text-sm">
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
                <span class="text-muted-foreground text-sm"
                  >{result.source}</span
                >
              </div>
            </div>
          {/each}
        </div>

        <!-- Pagination -->
        {#if searchResults.length > 0 && totalPages > 1}
          <nav
            class="mx-auto mt-8 flex w-full justify-center"
            aria-label="pagination"
          >
            <PaginationContent>
              <Button
                variant="ghost"
                size="default"
                class="gap-1 px-2.5"
                onclick={() => handlePaginationClick(currentPage - 1)}
                disabled={currentPage === 1}
              >
                <span class="hidden sm:block">Previous</span>
              </Button>

              {#each Array(totalPages) as _, i}
                {#if i + 1 === 1 || i + 1 === totalPages || (i + 1 >= currentPage - 1 && i + 1 <= currentPage + 1)}
                  <Button
                    variant={currentPage === i + 1 ? 'outline' : 'ghost'}
                    size="icon"
                    onclick={() => handlePaginationClick(i + 1)}
                    aria-current={currentPage === i + 1 ? 'page' : undefined}
                  >
                    {i + 1}
                  </Button>
                {:else if i + 1 === currentPage - 2 || i + 1 === currentPage + 2}
                  <PaginationEllipsis />
                {/if}
              {/each}

              <Button
                variant="ghost"
                size="default"
                class="gap-1 px-2.5"
                onclick={() => handlePaginationClick(currentPage + 1)}
                disabled={currentPage === totalPages}
              >
                <span class="hidden sm:block">Next</span>
              </Button>
            </PaginationContent>
          </nav>
        {:else}
          <div class="py-12 text-center">
            <p class="text-muted-foreground text-lg">
              No additional pages for "<span class="text-foreground"
                >{searchQuery}</span
              >"
            </p>
          </div>
        {/if}
      {/if}
    </div>
  {/if}
</div>
