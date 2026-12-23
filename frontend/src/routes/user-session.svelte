<script lang="ts">
  import { currentUserId } from '$lib/current-user';

  // Only your own: an admin's grants also reach other people's
  async function onlyMine(): Promise<string> {
    const me = await currentUserId();
    return me ? `&userId=${encodeURIComponent(me)}` : '';
  }
  import { onMount } from 'svelte';
  import {
    followRouteQuery,
    getLiveRouteParam,
    updateRouteQuery,
  } from '$lib/url';
  import { toast } from 'svelte-sonner';

  import { Trash2 } from 'lucide-svelte';
  import IconButton from '$lib/components/IconButton.svelte';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import * as Pagination from '$lib/components/ui/pagination';
  import * as AlertDialog from '$lib/components/ui/alert-dialog';
  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';

  // Types
  interface UserSession {
    id: string;
    sessionId: string;
    userId: string;
    ipAddress: string;
    userAgent: string;
    expiresAt: string;
    createdAt: string;
    updatedAt: string;
  }

  interface SessionResponse {
    requestId: string;
    duration: number;
    timestamp: number;
    operation: string;
    query: {};
    pagination: {
      total: number;
    };
    results: UserSession[];
  }

  // Component state
  let sessions = $state<UserSession[]>([]);
  let isLoading = $state(false);
  let isDeletingId = $state<string | null>(null);
  let currentPage = $state(1);
  let totalPages = $state(1);
  let totalItems = $state(0);
  let itemsPerPage = $state(10);
  let currentSessionId = $state<string | null>(null);
  let sessionToDelete = $state<string | null>(null);

  // Helpers

  /**
   * formatDate - Formats ISO date string to localized string
   */
  function formatDate(dateString: string): string {
    return new Date(dateString).toLocaleString();
  }

  /**
   * fetchCurrentSession - Fetches the current session from API
   */
  async function fetchCurrentSession() {
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-session/me`,
        {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        },
      );

      if (!response.ok) {
        throw new Error('Failed to fetch current session');
      }

      const data = await response.json();
      currentSessionId = data.result.sessionId;
    } catch (error) {
      console.error('Failed to fetch current session:', error);
      // Don't show toast - this is a non-critical failure
    }
  }

  // Handlers

  /**
   * handleDeleteClick - Opens confirmation dialog
   */
  function handleDeleteClick(sessionId: string) {
    sessionToDelete = sessionId;
  }

  /**
   * handleConfirmDelete - Executes deletion after user confirms
   */
  async function handleConfirmDelete() {
    if (!sessionToDelete) return;

    const sessionId = sessionToDelete;
    isDeletingId = sessionId;

    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-session/${sessionId}`,
        {
          method: 'DELETE',
        },
      );

      if (response.ok) {
        toast.success('Success', {
          description: 'Session deleted successfully',
        });

        // Remove session from UI immediately
        sessions = sessions.filter((s) => s.sessionId !== sessionId);

        // Refetch to update pagination
        await fetchSessions();
      } else {
        toast.error('Error', {
          description: 'Failed to delete session. Please try again.',
        });
      }
    } catch (error) {
      console.error('Failed to delete session:', error);
      toast.error('Error', {
        description: 'Failed to delete session. Please try again.',
      });
    } finally {
      isDeletingId = null;
      sessionToDelete = null; // Close dialog
    }
  }

  /**
   * handleCancelDelete - Closes dialog without deleting
   */
  function handleCancelDelete() {
    sessionToDelete = null;
  }

  /**
   * handlePageChange - Updates URL and fetches new page
   */
  function handlePageChange(newPage: number) {
    updateRouteQuery({ page: newPage > 1 ? newPage : null });

    // Fetch sessions for new page
    fetchSessions();

    // Scroll to top
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /**
   * fetchSessions - Fetches sessions from API
   */
  async function fetchSessions() {
    isLoading = true;

    try {
      const skip = (currentPage - 1) * itemsPerPage;
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-session?skip=${skip}&limit=${itemsPerPage}${await onlyMine()}`,
        {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        },
      );

      if (!response.ok) {
        throw new Error('Failed to fetch sessions');
      }

      const data: SessionResponse = await response.json();

      sessions = data.results;
      totalPages = Math.ceil(data.pagination.total / itemsPerPage);
      totalItems = data.pagination.total;
    } catch (error) {
      console.error('Failed to fetch sessions:', error);
      toast.error('Error', {
        description: 'Failed to load sessions. Please try again.',
      });
    } finally {
      isLoading = false;
    }
  }

  // Lifecycle

  /** The page the address asks for. Returns false if it was already shown. */
  function applyRoutePage(): boolean {
    const pageNum = parseInt(getLiveRouteParam('page') ?? '', 10);
    const next = !isNaN(pageNum) && pageNum > 0 ? pageNum : 1;
    if (next === currentPage) {
      return false;
    }
    currentPage = next;
    return true;
  }

  // Back, forward and an edited address show the page the address asks for
  $effect(() =>
    followRouteQuery(() => {
      if (applyRoutePage()) {
        fetchSessions();
      }
    }),
  );

  onMount(async () => {
    applyRoutePage();

    // Fetch both current session and session list in parallel
    await Promise.all([fetchCurrentSession(), fetchSessions()]);
  });
</script>

<div class="bg-background min-h-screen">
  <div class="text-foreground mx-auto max-w-4xl p-6">
    <!-- Header -->
    <header class="mb-8">
      <h1 class="text-3xl font-bold tracking-tight md:text-4xl">
        User Sessions
      </h1>
      <p class="text-muted-foreground mt-2">
        Manage your active sessions across different devices and locations
      </p>
    </header>

    <!-- Loading State -->
    {#if isLoading}
      <div class="space-y-4">
        {#each Array(3) as _}
          <div
            class="border-border flex items-center justify-between border-b py-4"
          >
            <div class="flex flex-col gap-2">
              <Skeleton class="h-5 w-48" />
              <Skeleton class="h-4 w-96" />
              <Skeleton class="h-3 w-64" />
              <Skeleton class="h-3 w-32" />
              <Skeleton class="h-3 w-32" />
            </div>
            <Skeleton class="h-9 w-24" />
          </div>
        {/each}
      </div>

      <!-- Empty State -->
    {:else if sessions.length === 0}
      <div class="py-12 text-center">
        <p class="text-muted-foreground text-lg">No active sessions found</p>
      </div>

      <!-- Session List -->
    {:else}
      <ul class="space-y-0">
        {#each sessions as session (session.sessionId)}
          <li
            class="hover:bg-accent/50 border-border flex items-center justify-between border-b px-6 py-4 transition-colors"
          >
            <!-- Left: Session info -->
            <div class="flex flex-col gap-1">
              <div class="flex items-center gap-2">
                <h2 class="text-foreground text-lg font-semibold">
                  {session.ipAddress}
                </h2>
                {#if session.sessionId === currentSessionId}
                  <span
                    class="bg-primary text-primary-foreground rounded px-2 py-0.5 text-xs font-medium"
                  >
                    Current Session
                  </span>
                {/if}
              </div>
              <p class="text-muted-foreground text-sm">
                {session.userAgent}
              </p>
              <span class="text-muted-foreground truncate text-xs">
                Session ID: {session.sessionId}
              </span>
              <span class="text-muted-foreground text-xs">
                Created: {formatDate(session.createdAt)}
              </span>
              <span class="text-muted-foreground text-xs">
                Expires: {formatDate(session.expiresAt)}
              </span>
            </div>

            <!-- Right: Delete button -->
            <IconButton
              label="Delete"
              variant="destructive"
              onclick={() => handleDeleteClick(session.sessionId)}
              disabled={isDeletingId !== null}
            >
              <Trash2 class="h-4 w-4" />
            </IconButton>
          </li>
        {/each}
      </ul>

      <!-- Pagination -->
      {#if totalPages > 1}
        <Pagination.Root
          count={totalItems}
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
      {/if}
    {/if}
  </div>
</div>

<!-- Delete Confirmation Dialog -->
<AlertDialog.Root open={sessionToDelete !== null}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Delete Session?</AlertDialog.Title>
      <AlertDialog.Description>
        Are you sure you want to delete this session? This action cannot be
        undone and will immediately log you out from that device or location.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel onclick={handleCancelDelete}
        >Cancel</AlertDialog.Cancel
      >
      <AlertDialog.Action
        onclick={handleConfirmDelete}
        disabled={isDeletingId !== null}
      >
        {isDeletingId === sessionToDelete ? 'Deleting...' : 'Delete Session'}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
