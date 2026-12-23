<script lang="ts">
  import { onMount } from 'svelte';
  import {
    followRouteQuery,
    getLiveRouteList,
    getLiveRouteParam,
    updateRouteQuery,
  } from '$lib/url';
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
    SheetClose,
    SheetContent,
    SheetFooter,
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

  interface TaskResult {
    id: string;
    userId: string;
    userIntegrationId: string | null;
    integrationDomain: string;
    taskType: string;
    status: string;
    payload: Record<string, unknown>;
    outputCount: number | null;
    followUpTaskCount: number | null;
    attemptsMade: number | null;
    error: string | null;
    queuedAt: string | null;
    startedAt: string | null;
    finishedAt: string | null;
    createdAt: string;
    updatedAt: string;
  }

  // The live view (queued/active) and the history view (completed/failed/
  // stalled) are the same endpoint filtered by status - one UI, two lenses.
  type Filter = 'active' | 'history' | 'all';
  const STATUSES_BY_FILTER: Record<Filter, string[]> = {
    active: ['queued', 'active'],
    history: ['completed', 'failed', 'stalled'],
    all: [],
  };
  // Every status, so the address can say "all" with inStatuses too. Absent
  // inStatuses means the default view, Active.
  const ALL_STATUSES = ['queued', 'active', 'completed', 'failed', 'stalled'];

  /** The inStatuses the address carries for a filter. */
  function statusesInAddress(next: Filter): string[] {
    return next === 'all' ? ALL_STATUSES : STATUSES_BY_FILTER[next];
  }

  /** The filter whose statuses are exactly `statuses`, else Active. */
  function filterForStatuses(statuses: string[]): Filter {
    const key = [...statuses].sort().join(',');
    for (const f of ['history', 'all'] as const) {
      if ([...statusesInAddress(f)].sort().join(',') === key) {
        return f;
      }
    }
    return 'active';
  }

  // State

  let tasks = $state<TaskResult[]>([]);
  let isLoading = $state(false);
  let filter = $state<Filter>('active');
  let currentPage = $state(1);
  let totalPages = $state(1);
  let totalItems = $state(0);
  let itemsPerPage = $state(25);
  const ITEMS_PER_PAGE_OPTIONS = [10, 25, 50, 100];

  // Integration filter: multi-select of the user's own integrations. The option
  // label is the integration's friendly name; its value is the user_integration
  // id, passed to the task API as inUserIntegrationIds.
  let integrationOptions = $state<{ id: string; label: string }[]>([]);
  let selectedIntegrationIds = $state<string[]>([]);

  let selectedTask = $state<TaskResult | null>(null);
  let isDetailOpen = $state(false);

  // Data

  async function fetchTasks() {
    isLoading = true;
    try {
      const skip = (currentPage - 1) * itemsPerPage;
      const params = new URLSearchParams();
      params.set('skip', String(skip));
      params.set('limit', String(itemsPerPage));
      for (const status of STATUSES_BY_FILTER[filter]) {
        params.append('inStatuses', status);
      }
      for (const id of selectedIntegrationIds) {
        params.append('inUserIntegrationIds', id);
      }

      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-integration-content-task?${params.toString()}`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );

      if (!response.ok) {
        throw new Error('Failed to fetch tasks');
      }

      const data = await response.json();
      tasks = data.results;
      totalItems = data.pagination.total;
      totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
    } catch (error) {
      console.error('Failed to fetch tasks:', error);
      toast.error('Error', {
        description: 'Failed to load tasks. Please try again.',
      });
    } finally {
      isLoading = false;
    }
  }

  // Load the user's integrations for the filter dropdown. Label = the
  // integration's custom name, else the catalog/manifest name, else the domain
  // (mirrors the My Integrations list). Value kept is the user_integration id.
  async function fetchIntegrationOptions() {
    try {
      const uiResponse = await authenticatedFetch(
        // Max page size is 100; fine until someone has >100 integrations.
        `${config.BACKEND_URL}/v1/user-integration?limit=100`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );
      if (!uiResponse.ok) return;
      const uiData = await uiResponse.json();
      const userIntegrations: Array<{
        id: string;
        name: string | null;
        integrationDomain: string;
      }> = uiData.results || [];

      const domains = [
        ...new Set(userIntegrations.map((u) => u.integrationDomain)),
      ];
      const nameByDomain: Record<string, string> = {};
      if (domains.length > 0) {
        const query = domains
          .map((d) => `inDomains[]=${encodeURIComponent(d)}`)
          .join('&');
        const manifestResponse = await authenticatedFetch(
          `${config.BACKEND_URL}/v1/integration?${query}`,
          { method: 'GET', headers: { 'Content-Type': 'application/json' } },
        );
        if (manifestResponse.ok) {
          const manifestData = await manifestResponse.json();
          for (const m of manifestData.results || []) {
            nameByDomain[m.domain] = m.name;
          }
        }
      }

      integrationOptions = userIntegrations.map((u) => ({
        id: u.id,
        label:
          u.name || nameByDomain[u.integrationDomain] || u.integrationDomain,
      }));
    } catch (error) {
      console.error('Failed to load integration filter options:', error);
    }
  }

  function setIntegrationFilter(ids: string[]) {
    selectedIntegrationIds = ids;
    currentPage = 1;
    updateRouteQuery({
      inUserIntegrationIds: ids.length ? ids.join(',') : null,
      page: null,
    });
    fetchTasks();
  }

  function setFilter(next: Filter) {
    if (filter === next) return;
    filter = next;
    currentPage = 1;
    updateRouteQuery({
      inStatuses: next === 'active' ? null : statusesInAddress(next).join(','),
      filter: null,
      page: null,
    });
    fetchTasks();
  }

  function handlePageChange(newPage: number) {
    currentPage = newPage;
    updateRouteQuery({ page: newPage > 1 ? newPage : null });
    fetchTasks();
  }

  function setItemsPerPage(next: number) {
    if (next === itemsPerPage) return;
    itemsPerPage = next;
    // Changing page size invalidates the current page offset - go back to 1.
    currentPage = 1;
    updateRouteQuery({ perPage: next === 25 ? null : next, page: null });
    fetchTasks();
  }

  function openDetail(task: TaskResult) {
    selectedTask = task;
    isDetailOpen = true;
  }

  // Display helpers

  function statusClass(status: string): string {
    switch (status) {
      case 'queued':
        return 'bg-amber-500/15 text-amber-600 dark:text-amber-400';
      case 'active':
        return 'bg-blue-500/15 text-blue-600 dark:text-blue-400';
      case 'completed':
        return 'bg-green-500/15 text-green-600 dark:text-green-400';
      case 'failed':
        return 'bg-red-500/15 text-red-600 dark:text-red-400';
      case 'stalled':
        return 'bg-muted text-muted-foreground';
      default:
        return 'bg-muted text-muted-foreground';
    }
  }

  function formatTime(value: string | null): string {
    if (!value) return '—';
    return new Date(value).toLocaleString();
  }

  /** The view the address asks for. */
  function readRouteState() {
    const statuses = getLiveRouteList('inStatuses');
    // `filter=history|all` is the old name, still read so old links work
    const legacy = getLiveRouteParam('filter');
    const nextFilter: Filter =
      statuses.length > 0
        ? filterForStatuses(statuses)
        : legacy === 'history' || legacy === 'all'
          ? legacy
          : 'active';
    const perPageNum = parseInt(getLiveRouteParam('perPage') ?? '', 10);
    const pageNum = parseInt(getLiveRouteParam('page') ?? '', 10);
    return {
      filter: nextFilter,
      itemsPerPage: ITEMS_PER_PAGE_OPTIONS.includes(perPageNum)
        ? perPageNum
        : 25,
      page: !isNaN(pageNum) && pageNum > 0 ? pageNum : 1,
      integrationIds: getLiveRouteList('inUserIntegrationIds'),
    };
  }

  /** Puts the address's view on screen. Returns false if it already was. */
  function applyRouteState(): boolean {
    const next = readRouteState();
    if (
      next.filter === filter &&
      next.itemsPerPage === itemsPerPage &&
      next.page === currentPage &&
      next.integrationIds.join(',') === selectedIntegrationIds.join(',')
    ) {
      return false;
    }
    filter = next.filter;
    itemsPerPage = next.itemsPerPage;
    currentPage = next.page;
    selectedIntegrationIds = next.integrationIds;
    return true;
  }

  // lifecycle

  onMount(() => {
    applyRouteState();
    fetchIntegrationOptions();
    fetchTasks();
  });

  // Back, forward and an edited address show what the address asks for
  $effect(() =>
    followRouteQuery(() => {
      if (applyRouteState()) {
        fetchTasks();
      }
    }),
  );
</script>

<Toaster />

<div class="bg-background min-h-screen">
  <div class="text-foreground mx-auto max-w-5xl p-6">
    <!-- Header -->
    <header class="mb-6">
      <h1 class="text-3xl font-bold tracking-tight md:text-4xl">Tasks</h1>
      <p class="text-muted-foreground mt-2">
        Integration sync tasks mirrored from the queue. Active shows what's
        queued or running now; History shows what's finished. The view is
        near-real-time.
      </p>
    </header>

    <!-- Filter -->
    <div class="mb-4 flex flex-wrap items-center gap-2">
      <Button
        variant={filter === 'active' ? 'default' : 'outline'}
        aria-pressed={filter === 'active'}
        size="sm"
        onclick={() => setFilter('active')}
      >
        Active
      </Button>
      <Button
        variant={filter === 'history' ? 'default' : 'outline'}
        aria-pressed={filter === 'history'}
        size="sm"
        onclick={() => setFilter('history')}
      >
        History
      </Button>
      <Button
        variant={filter === 'all' ? 'default' : 'outline'}
        aria-pressed={filter === 'all'}
        size="sm"
        onclick={() => setFilter('all')}
      >
        All
      </Button>

      <!-- Integration filter: multi-select of the user's integrations, keyed by
           user_integration id (-> inUserIntegrationIds). -->
      <div class="ml-auto flex items-center gap-2">
        <span class="text-muted-foreground text-sm">Integration</span>
        <Select
          type="multiple"
          value={selectedIntegrationIds}
          onValueChange={(v) => setIntegrationFilter(v)}
        >
          <SelectTrigger class="w-56">
            {selectedIntegrationIds.length === 0
              ? 'All integrations'
              : `${selectedIntegrationIds.length} selected`}
          </SelectTrigger>
          <SelectContent>
            {#each integrationOptions as opt (opt.id)}
              <SelectItem value={opt.id} label={opt.label} />
            {/each}
          </SelectContent>
        </Select>
        {#if selectedIntegrationIds.length > 0}
          <Button
            variant="ghost"
            size="sm"
            onclick={() => setIntegrationFilter([])}
          >
            Clear
          </Button>
        {/if}
      </div>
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
    {:else if tasks.length === 0}
      <div class="py-12 text-center">
        <p class="text-muted-foreground text-lg">
          {filter === 'active' ? 'No queued or running tasks' : 'No tasks yet'}
        </p>
      </div>

      <!-- Table -->
    {:else}
      <div class="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Status</TableHead>
              <TableHead>Integration</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Queued</TableHead>
              <TableHead>Finished</TableHead>
              <TableHead class="text-right">Outputs</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {#each tasks as task (task.id)}
              <TableRow class="cursor-pointer" onclick={() => openDetail(task)}>
                <TableCell>
                  <span
                    class={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ${statusClass(task.status)}`}
                  >
                    {task.status}
                  </span>
                </TableCell>
                <TableCell class="font-medium"
                  >{task.integrationDomain}</TableCell
                >
                <TableCell class="text-muted-foreground font-mono text-xs">
                  {task.taskType}
                </TableCell>
                <TableCell class="text-muted-foreground text-xs">
                  {formatTime(task.queuedAt ?? task.createdAt)}
                </TableCell>
                <TableCell class="text-muted-foreground text-xs">
                  {formatTime(task.finishedAt)}
                </TableCell>
                <TableCell class="text-right tabular-nums">
                  {task.outputCount ?? '—'}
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
  <SheetContent class="w-full gap-0 sm:w-1/2 sm:max-w-none">
    <SheetHeader>
      <SheetTitle>Task Detail</SheetTitle>
    </SheetHeader>

    {#if selectedTask}
      <div class="space-y-4 overflow-y-auto p-4">
        <dl class="grid grid-cols-3 gap-x-4 gap-y-2 text-sm">
          <dt class="text-muted-foreground">Status</dt>
          <dd class="col-span-2">
            <span
              class={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ${statusClass(selectedTask.status)}`}
            >
              {selectedTask.status}
            </span>
          </dd>

          <dt class="text-muted-foreground">Integration</dt>
          <dd class="col-span-2">{selectedTask.integrationDomain}</dd>

          <dt class="text-muted-foreground">Type</dt>
          <dd class="col-span-2 font-mono text-xs">{selectedTask.taskType}</dd>

          <dt class="text-muted-foreground">Queued</dt>
          <dd class="col-span-2">{formatTime(selectedTask.queuedAt)}</dd>

          <dt class="text-muted-foreground">Started</dt>
          <dd class="col-span-2">{formatTime(selectedTask.startedAt)}</dd>

          <dt class="text-muted-foreground">Finished</dt>
          <dd class="col-span-2">{formatTime(selectedTask.finishedAt)}</dd>

          <dt class="text-muted-foreground">Outputs</dt>
          <dd class="col-span-2 tabular-nums">
            {selectedTask.outputCount ?? '—'}
          </dd>

          <dt class="text-muted-foreground">Follow-ups</dt>
          <dd class="col-span-2 tabular-nums">
            {selectedTask.followUpTaskCount ?? '—'}
          </dd>

          <dt class="text-muted-foreground">Attempts</dt>
          <dd class="col-span-2 tabular-nums">
            {selectedTask.attemptsMade ?? '—'}
          </dd>
        </dl>

        {#if selectedTask.error}
          <div>
            <h3 class="mb-1 text-sm font-medium">Error</h3>
            <pre
              class="bg-background overflow-x-auto rounded-md border p-2 text-xs text-red-600 dark:text-red-400"><code
                >{selectedTask.error}</code
              ></pre>
          </div>
        {/if}

        <div>
          <h3 class="mb-1 text-sm font-medium">Task Payload</h3>
          <pre
            class="bg-background overflow-x-auto rounded-md border p-2 text-xs"><code
              >{JSON.stringify(selectedTask.payload, null, 2)}</code
            ></pre>
        </div>
      </div>
    {/if}
    <SheetFooter>
      <SheetClose>
        {#snippet child({ props })}
          <Button {...props} variant="outline">Close</Button>
        {/snippet}
      </SheetClose>
    </SheetFooter>
  </SheetContent>
</Sheet>
