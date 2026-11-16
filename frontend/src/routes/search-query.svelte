<script lang="ts">
  // Read-only history of the user's past search queries. Mirrors the User
  // Sessions screen (header + bordered list + pagination) but with no
  // per-row actions - it's purely a list, no buttons or interaction beyond
  // paging through it. Backend: GET /v1/search-query. Ticket KSTHxuh5.

  import { onMount } from 'svelte';
  import { getRouteParam, updateRouteQuery } from '$lib/url';
  import { toast } from 'svelte-sonner';

  import { Skeleton } from '$lib/components/ui/skeleton';
  import * as Pagination from '$lib/components/ui/pagination';
  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';

  // Types

  interface SearchQueryItem {
    id: string;
    // The recorded query params as submitted (q plus any filters).
    query: Record<string, any>;
    createdAt: string;
  }

  interface SearchQueryResponse {
    pagination: { total: number };
    results: SearchQueryItem[];
  }

  // State

  let queries = $state<SearchQueryItem[]>([]);
  let isLoading = $state(false);
  let currentPage = $state(1);
  let totalPages = $state(1);
  let totalItems = $state(0);
  const itemsPerPage = 20;

  // Helpers

  function formatDate(dateString: string): string {
    return new Date(dateString).toLocaleString();
  }

  // The search text is the headline; everything else in the stored query
  // object is a filter the user applied. An empty q is a valid "browse
  // everything" search, so label it rather than showing a blank line.
  function queryText(item: SearchQueryItem): string {
    const q = typeof item.query?.q === 'string' ? item.query.q.trim() : '';
    return q || '(no search text)';
  }

  // Data

  async function fetchQueries() {
    isLoading = true;
    try {
      const skip = (currentPage - 1) * itemsPerPage;
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/search-query?skip=${skip}&limit=${itemsPerPage}`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );

      if (!response.ok) {
        throw new Error('Failed to fetch search queries');
      }

      const data: SearchQueryResponse = await response.json();
      queries = data.results;
      totalItems = data.pagination.total;
      totalPages = Math.ceil(data.pagination.total / itemsPerPage);
    } catch (error) {
      console.error('Failed to fetch search queries:', error);
      toast.error('Error', {
        description: 'Failed to load your search history. Please try again.',
      });
    } finally {
      isLoading = false;
    }
  }

  function handlePageChange(newPage: number) {
    currentPage = newPage;
    updateRouteQuery({ page: newPage > 1 ? newPage : null });
    fetchQueries();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Lifecycle

  onMount(() => {
    const page = getRouteParam('page');
    if (page) {
      const pageNum = parseInt(page, 10);
      if (!isNaN(pageNum) && pageNum > 0) {
        currentPage = pageNum;
      }
    }
    fetchQueries();
  });
</script>

<div class="bg-background min-h-screen">
  <div class="text-foreground mx-auto max-w-4xl p-6">
    <!-- Header -->
    <header class="mb-8">
      <h1 class="text-3xl font-bold tracking-tight md:text-4xl">
        Search History
      </h1>
      <p class="text-muted-foreground mt-2">
        Every search you've run, most recent first.
      </p>
    </header>

    <!-- Loading -->
    {#if isLoading}
      <div class="space-y-0">
        {#each Array(6) as _}
          <div class="border-border flex flex-col gap-2 border-b py-4">
            <Skeleton class="h-5 w-72" />
            <Skeleton class="h-3 w-40" />
          </div>
        {/each}
      </div>

      <!-- Empty -->
    {:else if queries.length === 0}
      <div class="py-12 text-center">
        <p class="text-muted-foreground text-lg">No searches yet</p>
        <p class="text-muted-foreground mt-2 text-sm">
          Searches you run will show up here.
        </p>
      </div>

      <!-- List -->
    {:else}
      <ul class="space-y-0">
        {#each queries as item (item.id)}
          <li class="border-border flex flex-col gap-1 border-b px-2 py-4">
            <p class="text-foreground text-base font-medium break-words">
              {queryText(item)}
            </p>
            <span class="text-muted-foreground text-xs">
              {formatDate(item.createdAt)}
            </span>
          </li>
        {/each}
      </ul>

      <!-- Pagination -->
      {#if totalPages > 1}
        <div class="mt-6">
          <Pagination.Root
            count={totalItems}
            perPage={itemsPerPage}
            bind:page={currentPage}
            onPageChange={(page) => handlePageChange(page)}
          >
            {#snippet children({ pages, currentPage })}
              <Pagination.Content>
                <Pagination.Item>
                  <Pagination.Previous />
                </Pagination.Item>
                {#each pages as page (page.key)}
                  {#if page.type === 'ellipsis'}
                    <Pagination.Item>
                      <Pagination.Ellipsis />
                    </Pagination.Item>
                  {:else}
                    <Pagination.Item>
                      <Pagination.Link
                        {page}
                        isActive={currentPage === page.value}
                      >
                        {page.value}
                      </Pagination.Link>
                    </Pagination.Item>
                  {/if}
                {/each}
                <Pagination.Item>
                  <Pagination.Next />
                </Pagination.Item>
              </Pagination.Content>
            {/snippet}
          </Pagination.Root>
        </div>
      {/if}
    {/if}
  </div>
</div>
