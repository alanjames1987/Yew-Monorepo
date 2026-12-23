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
  interface OauthConsent {
    id: string;
    userId: string;
    oauthClientId: string;
    scope: string[];
    createdAt: string;
    updatedAt: string;
  }

  interface OauthClient {
    id: string;
    clientId: string;
    clientName: string | null;
  }

  interface OauthConsentResponse {
    pagination: {
      total: number;
    };
    results: OauthConsent[];
  }

  // Component state
  let consents = $state<OauthConsent[]>([]);
  // oauthClientId -> client, fetched in one batch per page rather than
  // one request per row - same pattern as embedding-config.svelte's
  // integrationCatalog.
  let clientsById = $state<Record<string, OauthClient>>({});
  let isLoading = $state(false);
  let isRevokingId = $state<string | null>(null);
  let currentPage = $state(1);
  let totalPages = $state(1);
  let totalItems = $state(0);
  let itemsPerPage = $state(10);
  let consentToRevoke = $state<string | null>(null);

  // Helpers

  function formatDate(dateString: string): string {
    return new Date(dateString).toLocaleString();
  }

  function clientName(consent: OauthConsent): string {
    return (
      clientsById[consent.oauthClientId]?.clientName ||
      clientsById[consent.oauthClientId]?.clientId ||
      'Unknown app'
    );
  }

  // Handlers

  function handleRevokeClick(consentId: string) {
    consentToRevoke = consentId;
  }

  function handleCancelRevoke() {
    consentToRevoke = null;
  }

  async function handleConfirmRevoke() {
    if (!consentToRevoke) return;

    const consentId = consentToRevoke;
    isRevokingId = consentId;

    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/oauth-consent/${consentId}`,
        {
          method: 'DELETE',
        },
      );

      if (response.ok) {
        toast.success('Success', {
          description: 'Access revoked successfully',
        });

        consents = consents.filter((c) => c.id !== consentId);

        await fetchConsents();
      } else {
        toast.error('Error', {
          description: 'Failed to revoke access. Please try again.',
        });
      }
    } catch (error) {
      console.error('Failed to revoke consent:', error);
      toast.error('Error', {
        description: 'Failed to revoke access. Please try again.',
      });
    } finally {
      isRevokingId = null;
      consentToRevoke = null;
    }
  }

  function handlePageChange(newPage: number) {
    updateRouteQuery({ page: newPage > 1 ? newPage : null });

    fetchConsents();

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function fetchConsents() {
    isLoading = true;

    try {
      const skip = (currentPage - 1) * itemsPerPage;
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/oauth-consent?skip=${skip}&limit=${itemsPerPage}${await onlyMine()}`,
        {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        },
      );

      if (!response.ok) {
        throw new Error('Failed to fetch OAuth grants');
      }

      const data: OauthConsentResponse = await response.json();

      consents = data.results;
      totalPages = Math.max(1, Math.ceil(data.pagination.total / itemsPerPage));
      totalItems = data.pagination.total;

      await fetchClientsFor(consents);
    } catch (error) {
      console.error('Failed to fetch OAuth grants:', error);
      toast.error('Error', {
        description: 'Failed to load OAuth grants. Please try again.',
      });
    } finally {
      isLoading = false;
    }
  }

  async function fetchClientsFor(pageConsents: OauthConsent[]) {
    const missingIds = [
      ...new Set(
        pageConsents
          .map((c) => c.oauthClientId)
          .filter((id) => !clientsById[id]),
      ),
    ];
    if (missingIds.length === 0) return;

    try {
      const url = new URL(`${config.BACKEND_URL}/v1/oauth-client`);
      missingIds.forEach((id) => url.searchParams.append('inIds[]', id));
      url.searchParams.set('limit', String(missingIds.length));

      const response = await authenticatedFetch(url.toString(), {});
      if (!response.ok) return;

      const data = await response.json();
      const fetched: OauthClient[] = data.results;
      const next = { ...clientsById };
      fetched.forEach((client) => {
        next[client.id] = client;
      });
      clientsById = next;
    } catch (error) {
      console.error('Failed to load OAuth client details:', error);
      // Non-critical - rows fall back to "Unknown app" below.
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
        fetchConsents();
      }
    }),
  );

  onMount(async () => {
    applyRoutePage();

    await fetchConsents();
  });
</script>

<div class="bg-background min-h-screen">
  <div class="text-foreground mx-auto max-w-4xl p-6">
    <!-- Header -->
    <header class="mb-8">
      <h1 class="text-3xl font-bold tracking-tight md:text-4xl">
        OAuth Tokens
      </h1>
      <p class="text-muted-foreground mt-2">
        Manage third-party apps that have been granted access to your account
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
              <Skeleton class="h-3 w-32" />
            </div>
            <Skeleton class="h-9 w-24" />
          </div>
        {/each}
      </div>

      <!-- Empty State -->
    {:else if consents.length === 0}
      <div class="py-12 text-center">
        <p class="text-muted-foreground text-lg">
          No third-party apps have been granted access yet
        </p>
      </div>

      <!-- Consent List -->
    {:else}
      <ul class="space-y-0">
        {#each consents as consent (consent.id)}
          <li
            class="hover:bg-accent/50 border-border flex items-center justify-between border-b px-6 py-4 transition-colors"
          >
            <!-- Left: Grant info -->
            <div class="flex flex-col gap-1">
              <h2 class="text-foreground text-lg font-semibold">
                {clientName(consent)}
              </h2>
              <p class="text-muted-foreground text-sm">
                Scopes: {consent.scope.length > 0
                  ? consent.scope.join(', ')
                  : 'none'}
              </p>
              <span class="text-muted-foreground text-xs">
                Granted: {formatDate(consent.createdAt)}
              </span>
            </div>

            <!-- Right: Revoke button -->
            <IconButton
              label="Revoke"
              variant="destructive"
              onclick={() => handleRevokeClick(consent.id)}
              disabled={isRevokingId !== null}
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

<!-- Revoke Confirmation Dialog -->
<AlertDialog.Root open={consentToRevoke !== null}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Revoke Access?</AlertDialog.Title>
      <AlertDialog.Description>
        Are you sure you want to revoke access for this app? This action cannot
        be undone and will immediately invalidate every token issued under this
        grant.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel onclick={handleCancelRevoke}
        >Cancel</AlertDialog.Cancel
      >
      <AlertDialog.Action
        onclick={handleConfirmRevoke}
        disabled={isRevokingId !== null}
      >
        {isRevokingId === consentToRevoke ? 'Revoking...' : 'Revoke Access'}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
