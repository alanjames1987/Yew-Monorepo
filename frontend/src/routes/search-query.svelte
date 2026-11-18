<script lang="ts">
  // Read-only history of the user's past searches, mirroring the Tasks page
  // (shadcn table + filter buttons + items-per-page + pagination + detail
  // sheet). Backend: GET /v1/search-query, filtered by source via
  // inSources (qlzkg7F8). Ticket KSTHxuh5.

  import { onMount } from 'svelte';
  import { getRouteParam, updateRouteQuery } from '$lib/url';
  import { toast } from 'svelte-sonner';

  import { Button } from '$lib/components/ui/button';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import { Toaster } from '$lib/components/ui/sonner';
  import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
  } from '$lib/components/ui/table';
  import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
  } from '$lib/components/ui/sheet';
  import * as Pagination from '$lib/components/ui/pagination';
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
  } from '$lib/components/ui/select';
  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';

  // Types

  interface SearchQueryItem {
    id: string;
    // The recorded query params as submitted (q plus any filters).
    query: Record<string, any>;
    source: string;
    createdAt: string;
  }

  // The source filter maps straight onto the API's inSources param: 'all'
  // sends none, 'api'/'mcp' send that single source.
  type Filter = 'all' | 'api' | 'mcp';

  // State

  let queries = $state<SearchQueryItem[]>([]);
  let isLoading = $state(false);
  let filter = $state<Filter>('all');
  let currentPage = $state(1);
  let totalPages = $state(1);
  let totalItems = $state(0);
  let itemsPerPage = $state(25);
  const ITEMS_PER_PAGE_OPTIONS = [10, 25, 50, 100];

  let selectedQuery = $state<SearchQueryItem | null>(null);
  let isDetailOpen = $state(false);

  // Data

  async function fetchQueries() {
    isLoading = true;
    try {
      const skip = (currentPage - 1) * itemsPerPage;
      const params = new URLSearchParams();
      params.set('skip', String(skip));
      params.set('limit', String(itemsPerPage));
      if (filter !== 'all') {
        params.append('inSources', filter);
      }

      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/search-query?${params.toString()}`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );

      if (!response.ok) {
        throw new Error('Failed to fetch search queries');
      }

      const data = await response.json();
      queries = data.results;
      totalItems = data.pagination.total;
      totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
    } catch (error) {
      console.error('Failed to fetch search queries:', error);
      toast.error('Error', {
        description: 'Failed to load your search history. Please try again.',
      });
    } finally {
      isLoading = false;
    }
  }

  function setFilter(next: Filter) {
    if (filter === next) return;
    filter = next;
    currentPage = 1;
    updateRouteQuery({ source: next === 'all' ? null : next, page: null });
    fetchQueries();
  }

  function handlePageChange(newPage: number) {
    currentPage = newPage;
    updateRouteQuery({ page: newPage > 1 ? newPage : null });
    fetchQueries();
  }

  function setItemsPerPage(next: number) {
    if (next === itemsPerPage) return;
    itemsPerPage = next;
    // Changing page size invalidates the current page offset - go back to 1.
    currentPage = 1;
    updateRouteQuery({ perPage: next === 25 ? null : next, page: null });
    fetchQueries();
  }

  function openDetail(item: SearchQueryItem) {
    selectedQuery = item;
    isDetailOpen = true;
  }

  // Display helpers

  function sourceClass(source: string): string {
    switch (source) {
      case 'api':
        return 'bg-blue-500/15 text-blue-600 dark:text-blue-400';
      case 'mcp':
        return 'bg-violet-500/15 text-violet-600 dark:text-violet-400';
      default:
        return 'bg-muted text-muted-foreground';
    }
  }

  function formatTime(value: string | null): string {
    if (!value) return '—';
    return new Date(value).toLocaleString();
  }

  // The search text is the headline; everything else in the stored query
  // object is a filter the user applied. An empty q is a valid "browse
  // everything" search, so label it rather than showing a blank cell.
  function queryText(item: SearchQueryItem): string {
    const q = typeof item.query?.q === 'string' ? item.query.q.trim() : '';
    return q || '(no search text)';
  }

  // lifecycle

  onMount(() => {
    const s = getRouteParam('source');
    if (s === 'api' || s === 'mcp') {
      filter = s;
    }
    const perPage = getRouteParam('perPage');
    if (perPage) {
      const perPageNum = parseInt(perPage, 10);
      if (ITEMS_PER_PAGE_OPTIONS.includes(perPageNum)) {
        itemsPerPage = perPageNum;
      }
    }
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

<Toaster />

<div class="bg-background min-h-screen">
  <div class="text-foreground mx-auto max-w-5xl p-6">
    <!-- Header -->
    <header class="mb-6">
      <h1 class="text-3xl font-bold tracking-tight md:text-4xl">
        Search History
      </h1>
      <p class="text-muted-foreground mt-2">
        Every search you've run, most recent first. Filter by where the search
        came from - the API or the MCP agent tools.
      </p>
    </header>

    <!-- Filter -->
    <div class="mb-4 flex gap-2">
      <Button
        variant={filter === 'all' ? 'default' : 'outline'}
        size="sm"
        onclick={() => setFilter('all')}
      >
        All
      </Button>
      <Button
        variant={filter === 'api' ? 'default' : 'outline'}
        size="sm"
        onclick={() => setFilter('api')}
      >
        API
      </Button>
      <Button
        variant={filter === 'mcp' ? 'default' : 'outline'}
        size="sm"
        onclick={() => setFilter('mcp')}
      >
        MCP
      </Button>
    </div>

    <!-- Total + items per page -->
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
      <p class="text-muted-foreground text-sm">
        Total:
        <span class="text-foreground font-medium tabular-nums"
          >{totalItems.toLocaleString()}</span
        >
      </p>
      <div class="flex items-center gap-2">
        <span class="text-muted-foreground text-sm">Items Per Page</span>
        <Select
          type="single"
          value={String(itemsPerPage)}
          onValueChange={(v) => setItemsPerPage(Number(v))}
        >
          <SelectTrigger class="w-20">{itemsPerPage}</SelectTrigger>
          <SelectContent>
            {#each ITEMS_PER_PAGE_OPTIONS as n}
              <SelectItem value={String(n)} label={String(n)} />
            {/each}
          </SelectContent>
        </Select>
      </div>
    </div>

    <!-- Loading -->
    {#if isLoading}
      <div class="space-y-2">
        {#each Array(5) as _}
          <Skeleton class="h-12 w-full" />
        {/each}
      </div>

      <!-- Empty -->
    {:else if queries.length === 0}
      <div class="py-12 text-center">
        <p class="text-muted-foreground text-lg">No searches yet</p>
      </div>

      <!-- Table -->
    {:else}
      <div class="rounded-md border">
        <!-- table-fixed so Query gets all the leftover width (and truncates a
             long query to one line) while Time/Source are sized to their
             content - otherwise auto-layout dumps the slack into Time, leaving
             Query cramped next to a huge empty Time column (xAxS9rGi). -->
        <Table class="table-fixed">
          <TableHeader>
            <TableRow>
              <TableHead>Query</TableHead>
              <TableHead class="w-48">Time</TableHead>
              <TableHead class="w-28">Source</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {#each queries as item (item.id)}
              <TableRow class="cursor-pointer" onclick={() => openDetail(item)}>
                <!-- Query fills the remaining width (table-fixed above) and
                     ellipsizes a long query to one line. Full text is in the
                     detail sheet on click and the hover title (xAxS9rGi). -->
                <TableCell class="truncate font-medium" title={queryText(item)}>
                  {queryText(item)}
                </TableCell>
                <TableCell class="text-muted-foreground whitespace-nowrap text-xs">
                  {formatTime(item.createdAt)}
                </TableCell>
                <TableCell class="whitespace-nowrap">
                  <span
                    class={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium uppercase ${sourceClass(item.source)}`}
                  >
                    {item.source}
                  </span>
                </TableCell>
              </TableRow>
            {/each}
          </TableBody>
        </Table>
      </div>

      <!-- Pagination -->
      {#if totalPages > 1}
        <div class="mt-6">
          <Pagination.Root
            count={totalItems}
            bind:page={currentPage}
            perPage={itemsPerPage}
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

<!-- Detail Sheet -->
<Sheet bind:open={isDetailOpen}>
  <SheetContent class="w-full gap-0 overflow-y-auto sm:w-1/2 sm:max-w-none">
    <SheetHeader>
      <SheetTitle>Search Detail</SheetTitle>
    </SheetHeader>

    {#if selectedQuery}
      <div class="space-y-4 p-4">
        <dl class="grid grid-cols-3 gap-x-4 gap-y-2 text-sm">
          <dt class="text-muted-foreground">Query</dt>
          <dd class="col-span-2 font-medium break-words">
            {queryText(selectedQuery)}
          </dd>

          <dt class="text-muted-foreground">Source</dt>
          <dd class="col-span-2">
            <span
              class={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium uppercase ${sourceClass(selectedQuery.source)}`}
            >
              {selectedQuery.source}
            </span>
          </dd>

          <dt class="text-muted-foreground">Time</dt>
          <dd class="col-span-2">{formatTime(selectedQuery.createdAt)}</dd>
        </dl>

        <div>
          <h3 class="mb-1 text-sm font-medium">Query Parameters</h3>
          <pre
            class="bg-background overflow-x-auto rounded-md border p-2 text-xs"><code
              >{JSON.stringify(selectedQuery.query, null, 2)}</code
            ></pre>
        </div>
      </div>
    {/if}
  </SheetContent>
</Sheet>
