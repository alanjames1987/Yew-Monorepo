<script lang="ts">
  // @ts-nocheck - bits-ui pagination slot props type inference issue
  import { Search } from 'lucide-svelte';
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';

  import { Input } from '$lib/components/ui/input';
  import { Button } from '$lib/components/ui/button';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
  } from '$lib/components/ui/select';
  import {
    PaginationContent,
    PaginationEllipsis,
  } from '$lib/components/ui/pagination';
  import { Toaster } from '$lib/components/ui/sonner';
  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';

  // Types
  interface SearchResult {
    id: string;
    title: string;
    url: string;
    body: string;
    icon: string;
    source: string;
  }

  interface ApiSearchResult {
    id: string;
    userId: string;
    userIntegrationId: string;
    integrationDomain: string;
    content: Record<string, any>;
    contentSize: number | null;
    externalId: string | null;
    externalTimestamp: string | null;
    searchableText: string | null;
    createdAt: string;
    updatedAt: string;
  }

  interface ApiSearchResponse {
    requestId: string;
    timestamp: string;
    operation: string;
    query: {
      q: string;
      skip: number;
      limit: number;
    };
    pagination: {
      total: number;
    };
    results: ApiSearchResult[];
  }

  // Constants
  const RESULTS_PER_PAGE = 10;

  // Search engine selector (in/nin API shape - see
  // plans/elasticsearch-part-1.md; the dropdown itself only ever picks one,
  // sent as a single-element inEngines array to the array-shaped API)
  type SearchEngine = 'postgres' | 'elasticsearch';

  const ENGINE_LABELS: Record<SearchEngine, string> = {
    postgres: 'Postgres',
    elasticsearch: 'Elasticsearch',
  };

  // Integration icon and name mapping
  const INTEGRATION_INFO: Record<string, { icon: string; name: string }> = {
    gmail: { icon: '📧', name: 'Gmail' },
    slack: { icon: '💬', name: 'Slack' },
    'google-drive': { icon: '📄', name: 'Google Drive' },
    'hello-world': { icon: '👋', name: 'Hello World' },
    crawler: { icon: '🌐', name: 'Crawler' },
    ftp: { icon: '📁', name: 'FTP' },
  };

  // State
  let searchQuery = $state('');
  let searchInput = $state('');
  let searchEngine = $state<SearchEngine>('postgres');
  let searchResults = $state<SearchResult[]>([]);
  let isLoading = $state(false);
  let hasSearched = $state(false);

  // Pagination state
  let currentPage = $state(1);
  let totalPages = $state(1);
  let totalResults = $state(0);

  // Helper functions

  /**
   * Map API search result to display format
   *
   * Every integration now produces a consistent content shape
   * (title/summary/body/source/metadata - see
   * plans/user-integration-content-polymorphic.md), so no per-domain
   * branching is needed here anymore.
   */
  function mapApiResultToDisplay(apiResult: ApiSearchResult): SearchResult {
    const integration = INTEGRATION_INFO[apiResult.integrationDomain] || {
      icon: '📄',
      name: apiResult.integrationDomain,
    };
    const content = apiResult.content || {};

    const title = content.title || 'Untitled';
    const body =
      content.summary ||
      content.body ||
      apiResult.searchableText ||
      'No content available';
    const url = content.source || '#';

    return {
      id: apiResult.id,
      title: title.substring(0, 200), // Limit title length
      body: body.substring(0, 300), // Limit body length
      url,
      icon: integration.icon,
      source: integration.name,
    };
  }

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

  /**
   * handleEngineChange - Switches which search engine answers the query.
   * Re-runs the current search immediately if one is already active.
   */
  function handleEngineChange(engine: SearchEngine) {
    searchEngine = engine;

    if (hasSearched) {
      currentPage = 1;
      performSearch();
    }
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
    url.searchParams.set('inEngines', searchEngine);

    if (currentPage > 1) {
      url.searchParams.set('page', currentPage.toString());
    } else {
      url.searchParams.delete('page');
    }

    window.history.pushState({}, '', url);

    // Set loading state
    isLoading = true;

    try {
      // Calculate skip for pagination
      const skip = (currentPage - 1) * RESULTS_PER_PAGE;

      // Build API URL with query parameters
      const apiUrl = new URL(`${config.BACKEND_URL}/v1/search`);
      apiUrl.searchParams.set('q', searchQuery);
      apiUrl.searchParams.set('skip', skip.toString());
      apiUrl.searchParams.set('limit', RESULTS_PER_PAGE.toString());
      apiUrl.searchParams.append('inEngines', searchEngine);

      // Call the API
      const response = await authenticatedFetch(apiUrl.toString(), {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`Search failed: ${response.statusText}`);
      }

      const data: ApiSearchResponse = await response.json();

      // Map API results to display format
      searchResults = data.results.map(mapApiResultToDisplay);

      // Update pagination state
      totalResults = data.pagination.total;
      totalPages = Math.ceil(totalResults / RESULTS_PER_PAGE);

      // Scroll to top of results
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      console.error('Search error:', error);
      toast.error(
        error instanceof Error ? error.message : 'Failed to perform search',
      );
      searchResults = [];
      totalResults = 0;
      totalPages = 1;
    } finally {
      isLoading = false;
    }
  }

  // lifecycle

  onMount(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const query = urlParams.get('q') || '';
    const page = urlParams.get('page');
    const engine = urlParams.get('inEngines');

    if (engine === 'postgres' || engine === 'elasticsearch') {
      searchEngine = engine;
    }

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

<Toaster />

<div class="bg-background min-h-screen">
  {#if !hasSearched}
    <!-- Initial State: Centered Search -->
    <div class="flex min-h-screen items-center justify-center px-4">
      <div class="w-full max-w-2xl">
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

        <!-- Search Engine Selector -->
        <div class="mt-2 flex justify-center">
          <Select
            type="single"
            value={searchEngine}
            onValueChange={(v) => handleEngineChange(v as SearchEngine)}
          >
            <SelectTrigger class="w-48" aria-label="Search engine">
              {ENGINE_LABELS[searchEngine]}
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="postgres" label="Postgres" />
              <SelectItem value="elasticsearch" label="Elasticsearch" />
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  {:else}
    <!-- Results State: Top Search + Results -->
    <div class="text-foreground mx-auto max-w-4xl p-6">
      <!-- Search Bar at Top -->
      <div class="mb-2 flex gap-0">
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

      <!-- Search Engine Selector -->
      <div class="mb-8">
        <Select
          type="single"
          value={searchEngine}
          onValueChange={(v) => handleEngineChange(v as SearchEngine)}
        >
          <SelectTrigger class="w-48" aria-label="Search engine">
            {ENGINE_LABELS[searchEngine]}
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="postgres" label="Postgres" />
            <SelectItem value="elasticsearch" label="Elasticsearch" />
          </SelectContent>
        </Select>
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
                href={`${result.url}`}
                target="_blank"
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
