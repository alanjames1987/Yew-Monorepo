<script lang="ts">
  import { onMount } from 'svelte';

  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
  } from '$lib/components/ui/dialog';
  import { SidebarTrigger } from '$lib/components/ui/sidebar';
  import * as Pagination from '$lib/components/ui/pagination';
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
  let isModalOpen = $state(false);
  let selectedIntegration = $state<UserIntegrationDisplay | null>(null);
  let configValue = $state('');
  let isSubmitting = $state(false);
  let currentPage = $state(1);
  let totalPages = $state(1);
  let totalItems = $state(0);
  let itemsPerPage = $state(10);

  // handlers

  /**
   * handleModalCancel - Closes modal and clears state
   */
  function handleModalCancel() {
    configValue = '';
    isModalOpen = false;
    selectedIntegration = null;
  }

  /**
   * handleRemoveClick - Opens modal to configure integration
   */
  function handleRemoveClick(integration: UserIntegrationDisplay) {
    configValue = '';
    selectedIntegration = integration;
    isModalOpen = true;
  }

  /**
   * handleModalSubmit - Submits integration configuration
   */
  async function handleModalSubmit() {
    if (!configValue.trim() || !selectedIntegration) {
      return;
    }

    isSubmitting = true;

    try {
      // Simulate API delay
      await new Promise((resolve) => setTimeout(resolve, 1000));

      // TODO: Replace with actual API call
      // const response = await fetch('/api/v1/user-integration', {
      //   method: 'POST',
      //   headers: { 'Content-Type': 'application/json' },
      //   body: JSON.stringify({
      //     domain: selectedIntegration.integrationDomain,
      //     config: configValue
      //   })
      // });
      //
      // if (!response.ok) throw new Error('Failed to add integration');

      console.log(
        'Added integration:',
        selectedIntegration.integrationDomain,
        configValue,
      );

      // Close modal on success
      handleModalCancel();

      // TODO: Navigate to user-integration page or show success message
      // window.location.hash = '#/user-integration';
    } catch (error) {
      console.error('Failed to add integration:', error);
      // TODO: Show error toast
    } finally {
      isSubmitting = false;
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

<div class="bg-background text-foreground mx-auto min-h-screen p-6">
  <div class="mb-4">
    <SidebarTrigger />
  </div>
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
                (e.currentTarget as HTMLImageElement).src = '/images/icon.png';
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

          <!-- Right: Remove button -->
          <Button onclick={() => handleRemoveClick(integration)}>
            Remove Integration
          </Button>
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

<!-- Configuration Modal -->
<Dialog bind:open={isModalOpen}>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>{selectedIntegration?.name}</DialogTitle>
      <DialogDescription>
        Configure your {selectedIntegration?.name} integration
      </DialogDescription>
    </DialogHeader>

    <div class="py-4">
      <Input
        bind:value={configValue}
        placeholder="Enter configuration value"
        disabled={isSubmitting}
      />
    </div>

    <DialogFooter>
      <Button
        variant="outline"
        onclick={handleModalCancel}
        disabled={isSubmitting}
      >
        Cancel
      </Button>
      <Button onclick={handleModalSubmit} disabled={isSubmitting}>
        {isSubmitting ? 'Adding...' : 'Add Integration'}
      </Button>
    </DialogFooter>
  </DialogContent>
</Dialog>
