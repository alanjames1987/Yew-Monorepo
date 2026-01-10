<script lang="ts">
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';
  import { Eye } from 'lucide-svelte';

  import { Button } from '$lib/components/ui/button';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import { SidebarTrigger } from '$lib/components/ui/sidebar';
  import { Toaster } from '$lib/components/ui/sonner';
  import * as Pagination from '$lib/components/ui/pagination';
  import * as AlertDialog from '$lib/components/ui/alert-dialog';
  import { config } from '$lib/config';

  // Types

  // User integration configuration data from /v1/user-integration
  interface UserIntegration {
    id: string;
    userId: string;
    integrationId: string;
    integrationDomain: string;
    config: Record<string, any>;
    meta: Record<string, any>;
    status: 'active' | 'inactive' | 'error';
    createdAt: string;
    updatedAt: string;
  }

  // Integration manifest data from /v1/integration
  interface IntegrationManifest {
    domain: string;
    name: string;
    description: string;
    version: string;
    author: string;
    manifest: string;
    controlFlow: any;
  }

  // Combined data for display
  interface UserIntegrationDisplay {
    // From user-integration
    id: string;
    integrationDomain: string;
    config: Record<string, any>;
    status: 'active' | 'inactive' | 'error';
    createdAt: string;
    updatedAt: string;

    // From integration manifest
    name: string;
    description: string;
    version: string;
    icon: string; // Constructed URL
  }

  // Component state
  let integrations = $state<UserIntegrationDisplay[]>([]);
  let isLoading = $state(false);
  let integrationToDelete = $state<UserIntegrationDisplay | null>(null);
  let isDeletingId = $state<string | null>(null);
  let currentPage = $state(1);
  let totalPages = $state(1);
  let totalItems = $state(0);
  let itemsPerPage = $state(10);

  // handlers

  /**
   * handleViewDetailsClick - Navigates to integration detail page
   */
  function handleViewDetailsClick(integration: UserIntegrationDisplay) {
    window.location.href = `/#/user-integration/${integration.id}`;
  }

  /**
   * handleRemoveClick - Opens confirmation dialog
   */
  function handleRemoveClick(integration: UserIntegrationDisplay) {
    integrationToDelete = integration;
  }

  /**
   * handleCancelDelete - Closes dialog without deleting
   */
  function handleCancelDelete() {
    integrationToDelete = null;
  }

  /**
   * handleConfirmDelete - Executes deletion after user confirms
   */
  async function handleConfirmDelete() {
    if (!integrationToDelete) return;

    const integrationId = integrationToDelete.id;
    isDeletingId = integrationId;

    try {
      const response = await fetch(
        `${config.BACKEND_URL}/v1/user-integration/${integrationId}`,
        {
          method: 'DELETE',
          credentials: 'include',
        },
      );

      if (response.ok) {
        toast.success('Success', {
          description: 'Integration removed successfully',
        });

        // Remove integration from UI immediately
        integrations = integrations.filter((i) => i.id !== integrationId);

        // Refetch to update pagination
        await fetchIntegrations();
      } else {
        toast.error('Error', {
          description: 'Failed to remove integration. Please try again.',
        });
      }
    } catch (error) {
      console.error('Failed to remove integration:', error);
      toast.error('Error', {
        description: 'Failed to remove integration. Please try again.',
      });
    } finally {
      isDeletingId = null;
      integrationToDelete = null; // Close dialog
    }
  }

  /**
   * handlePageChange - Updates URL and fetches new page
   */
  function handlePageChange(newPage: number) {
    const url = new URL(window.location.href);

    if (newPage > 1) {
      url.searchParams.set('page', newPage.toString());
    } else {
      url.searchParams.delete('page');
    }

    window.history.pushState({}, '', url);
    fetchIntegrations();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /**
   * fetchIntegrations - Fetches integrations from API
   */
  async function fetchIntegrations() {
    isLoading = true;

    try {
      // Step 1: Fetch user integrations with pagination
      const skip = (currentPage - 1) * itemsPerPage;
      const userIntegrationsResponse = await fetch(
        `${config.BACKEND_URL}/v1/user-integration?skip=${skip}&limit=${itemsPerPage}`,
        {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
        },
      );

      if (!userIntegrationsResponse.ok) {
        throw new Error('Failed to fetch user integrations');
      }

      const userIntegrationsData = await userIntegrationsResponse.json();
      const userIntegrations: UserIntegration[] = userIntegrationsData.results;

      // Update pagination based on user-integrations total
      totalPages = Math.ceil(
        userIntegrationsData.pagination.total / itemsPerPage,
      );
      totalItems = userIntegrationsData.pagination.total;

      // Handle empty state
      if (userIntegrations.length === 0) {
        integrations = [];
        return;
      }

      // Step 2: Extract unique domains
      const domains = userIntegrations.map((ui) => ui.integrationDomain);

      // Step 3: Fetch integration manifests using inDomains filter
      const domainsQuery = domains
        .map((d) => `inDomains[]=${encodeURIComponent(d)}`)
        .join('&');
      const integrationsResponse = await fetch(
        `${config.BACKEND_URL}/v1/integration?${domainsQuery}`,
        {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
        },
      );

      if (!integrationsResponse.ok) {
        throw new Error('Failed to fetch integration manifests');
      }

      const integrationsData = await integrationsResponse.json();
      const integrationManifests: IntegrationManifest[] =
        integrationsData.results;

      // Step 4: Create lookup map for integration manifests by domain
      const manifestMap = new Map<string, IntegrationManifest>();
      integrationManifests.forEach((manifest) => {
        manifestMap.set(manifest.domain, manifest);
      });

      // Step 5: Combine data
      integrations = userIntegrations.map((ui) => {
        const manifest = manifestMap.get(ui.integrationDomain);

        return {
          // From user-integration
          id: ui.id,
          integrationDomain: ui.integrationDomain,
          config: ui.config,
          status: ui.status,
          createdAt: ui.createdAt,
          updatedAt: ui.updatedAt,

          // From integration manifest (with fallbacks)
          name: manifest?.name || ui.integrationDomain,
          description: manifest?.description || 'No description available',
          version: manifest?.version || 'Unknown',
          icon: `${config.BACKEND_URL}/v1/integration/${ui.integrationDomain}/icon.png`,
        };
      });
    } catch (error) {
      console.error('Failed to fetch integrations:', error);
      // Could add toast notification here
    } finally {
      isLoading = false;
    }
  }

  // lifecycle

  onMount(async () => {
    // Read URL query parameters
    const urlParams = new URLSearchParams(window.location.search);
    const page = urlParams.get('page');

    // Set page from URL if present
    if (page) {
      const pageNum = parseInt(page, 10);
      if (!isNaN(pageNum) && pageNum > 0) {
        currentPage = pageNum;
      }
    }

    await fetchIntegrations();
  });
</script>

<div class="bg-background min-h-screen">
  <SidebarTrigger />
  <div class="text-foreground mx-auto p-6 pt-0">
    <!-- Header -->
    <header class="mb-8">
      <h1 class="text-3xl font-bold tracking-tight md:text-4xl">
        User Integrations
      </h1>
      <p class="text-muted-foreground mt-2">Your configured data sources.</p>
    </header>

    <!-- Loading State -->
    {#if isLoading}
      <div class="space-y-4">
        {#each Array(3) as _}
          <div
            class="border-border flex items-center justify-between border-b py-4"
          >
            <div class="flex items-center gap-4">
              <Skeleton class="h-12 w-12 rounded" />
              <div class="space-y-2">
                <Skeleton class="h-5 w-32" />
                <Skeleton class="h-4 w-64" />
                <Skeleton class="h-3 w-16" />
              </div>
            </div>
            <Skeleton class="h-9 w-32" />
          </div>
        {/each}
      </div>

      <!-- Empty State -->
    {:else if integrations.length === 0}
      <div class="py-12 text-center">
        <p class="text-muted-foreground text-lg">No integrations available</p>
      </div>

      <!-- Integration List -->
    {:else}
      <ul class="space-y-0">
        {#each integrations as integration (integration.id)}
          <li
            class="hover:bg-accent/50 border-border flex items-center justify-between border-b px-6 py-4 transition-colors"
          >
            <!-- Left: Integration info -->
            <div class="flex items-center gap-4">
              <!-- Icon -->
              <img
                src={integration.icon}
                alt={`${integration.name} icon`}
                onerror={(e) => {
                  (e.currentTarget as HTMLImageElement).src =
                    '/images/icon.png';
                }}
                class="h-12 w-12 rounded"
              />

              <!-- Details -->
              <div class="flex flex-col gap-1">
                <h2 class="text-foreground text-lg font-semibold">
                  {integration.name}
                </h2>
                <p class="text-muted-foreground text-sm">
                  {integration.description}
                </p>
                <div class="text-muted-foreground flex gap-2 text-xs">
                  <span>Version {integration.version}</span>
                  <span>•</span>
                  <span class="capitalize">{integration.status}</span>
                </div>
              </div>
            </div>

            <!-- Right: Action buttons -->
            <div class="flex gap-2">
              <Button
                variant="outline"
                onclick={() => handleViewDetailsClick(integration)}
                class="gap-2"
              >
                <Eye class="h-4 w-4" />
                View Details
              </Button>
              <Button
                variant="destructive"
                onclick={() => handleRemoveClick(integration)}
                disabled={isDeletingId !== null}
              >
                Remove Integration
              </Button>
            </div>
          </li>
        {/each}
      </ul>

      <!-- Pagination -->
      {#if totalPages > 1}
        <div class="mt-8">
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
        </div>
      {/if}
    {/if}
  </div>
</div>

<Toaster />

<!-- Delete Confirmation Dialog -->
<AlertDialog.Root open={integrationToDelete !== null}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Remove Integration?</AlertDialog.Title>
      <AlertDialog.Description>
        Are you sure you want to remove "{integrationToDelete?.name}"? This
        action cannot be undone and will delete all synced content from this
        integration.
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
        {isDeletingId === integrationToDelete?.id
          ? 'Removing...'
          : 'Remove Integration'}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
