<script lang="ts">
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

  interface TaskResult {
    id: string;
    userId: string;
    userIntegrationId: string | null;
    integrationDomain: string;
    taskType: string;
    status: string;
    payload: Record<string, any>;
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

  // State

  let tasks = $state<TaskResult[]>([]);
  let isLoading = $state(false);
  let filter = $state<Filter>('active');
  let currentPage = $state(1);
  let totalPages = $state(1);
  let totalItems = $state(0);
  let itemsPerPage = $state(25);
  const ITEMS_PER_PAGE_OPTIONS = [10, 25, 50, 100];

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

  function setFilter(next: Filter) {
    if (filter === next) return;
    filter = next;
    currentPage = 1;
    updateRouteQuery({ filter: next === 'active' ? null : next, page: null });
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

  // lifecycle

  onMount(() => {
    const f = getRouteParam('filter');
    if (f === 'history' || f === 'all') {
      filter = f;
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
    fetchTasks();
  });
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
    <div class="mb-4 flex gap-2">
      <Button
        variant={filter === 'active' ? 'default' : 'outline'}
        size="sm"
        onclick={() => setFilter('active')}
      >
        Active
      </Button>
      <Button
        variant={filter === 'history' ? 'default' : 'outline'}
        size="sm"
        onclick={() => setFilter('history')}
      >
        History
      </Button>
      <Button
        variant={filter === 'all' ? 'default' : 'outline'}
        size="sm"
        onclick={() => setFilter('all')}
      >
        All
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
  <SheetContent class="w-full gap-0 overflow-y-auto sm:w-1/2 sm:max-w-none">
    <SheetHeader>
      <SheetTitle>Task Detail</SheetTitle>
    </SheetHeader>

    {#if selectedTask}
      <div class="space-y-4 p-4">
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
  </SheetContent>
</Sheet>
