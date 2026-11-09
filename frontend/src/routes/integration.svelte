<script lang="ts">
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';

  import { Button } from '$lib/components/ui/button';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
  } from '$lib/components/ui/dialog';
  import * as Pagination from '$lib/components/ui/pagination';
  import { Toaster } from '$lib/components/ui/sonner';

  import DynamicIntegrationForm from '$lib/components/integration/DynamicIntegrationForm.svelte';

  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';

  // Types
  interface Integration {
    domain: string;
    name: string;
    icon: string;
    description: string;
    version: string;
    controlFlow: any[];
  }

  // Component state
  let integrations = $state<Integration[]>([]);
  let isLoading = $state(false);
  let isModalOpen = $state(false);
  let selectedIntegration = $state<Integration | null>(null);
  let currentPage = $state(1);
  let totalPages = $state(1);
  let totalItems = $state(0);
  let itemsPerPage = $state(10);

  // handlers

  /**
   * handleModalCancel - Closes modal and clears state
   */
  function handleModalCancel() {
    isModalOpen = false;
    selectedIntegration = null;
  }

  /**
   * handleAddClick - Opens modal to configure integration
   */
  function handleAddClick(integration: Integration) {
    selectedIntegration = integration;
    isModalOpen = true;
  }

  /**
   * handleDynamicFormSubmit - Submits integration configuration
   */
  async function handleDynamicFormSubmit(formData: Record<string, any>) {
    if (!selectedIntegration) return;

    try {
      const rawPollInterval = formData.pollIntervalMinutes;
      const parsedPollInterval =
        rawPollInterval !== undefined &&
        rawPollInterval !== null &&
        rawPollInterval !== ''
          ? Number(rawPollInterval)
          : undefined;

      const credentials = { ...formData };
      delete credentials.pollIntervalMinutes;

      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-integration`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            integrationId: selectedIntegration.domain,
            integrationDomain: selectedIntegration.domain,
            credentials,
            status: 'active',
            ...(Number.isFinite(parsedPollInterval)
              ? { pollIntervalMinutes: parsedPollInterval }
              : {}),
          }),
        },
      );

      if (!response.ok) {
        throw new Error('Failed to add integration');
      }

      toast.success('Success', {
        description: `${selectedIntegration.name} integration added successfully`,
      });

      handleModalCancel();

      // TODO: Navigate to user-integration page or refresh list
    } catch (error) {
      console.error('Failed to add integration:', error);
      toast.error('Error', {
        description: 'Failed to add integration. Please try again.',
      });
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
      const skip = (currentPage - 1) * itemsPerPage;
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/integration?skip=${skip}&limit=${itemsPerPage}`,
        {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        },
      );

      if (!response.ok) {
        throw new Error('Failed to fetch integrations');
      }

      const data = await response.json();

      integrations = data.results;
      totalPages = Math.ceil(data.pagination.total / itemsPerPage);
      totalItems = data.pagination.total;
    } catch (error) {
      console.error('Failed to fetch integrations:', error);
      toast.error('Error', {
        description: 'Failed to load integrations. Please try again.',
      });
    } finally {
      isLoading = false;
    }
  }

  // lifecycle

  onMount(async () => {
    // Read URL query parameters
    const urlParams = new URLSearchParams(window.location.search);

    // Check for OAuth error messages (errors redirect here)
    const error = urlParams.get('error');
    const message = urlParams.get('message');

    console.log(error);

    if (error === 'true' && message) {
      console.log('test');
      toast.error('Error', {
        description: decodeURIComponent(message),
      });
    }

    // Read page URL query parameter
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

<Toaster />

<div class="bg-background min-h-screen">
  <div class="text-foreground mx-auto p-6">
    <!-- Header -->
    <header class="mb-8">
      <h1 class="text-3xl font-bold tracking-tight md:text-4xl" data-tutorial-anchor="integration-title">
        Integrations
      </h1>
      <p class="text-muted-foreground mt-2">
        Connect data sources to search through your content
      </p>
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
        {#each integrations as integration (integration.domain)}
          <!-- Stacked below sm: so the Add button wraps under the
               integration details instead of being squeezed into the
               same row on narrow viewports - same fix as WW8V8lxx. See
               Trello card Du9W1Vvt. -->
          <li
            class="hover:bg-accent/50 border-border flex flex-col gap-4 border-b px-6 py-4 transition-colors sm:flex-row sm:items-center sm:justify-between"
          >
            <!-- Left: Integration info -->
            <div class="flex items-center gap-4">
              <!-- Icon -->
              <img
                src={`${config.BACKEND_URL}/v1/integration/${integration.domain}/icon.png`}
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
                <span class="text-muted-foreground text-xs">
                  Version {integration.version}
                </span>
              </div>
            </div>

            <!-- Right: Add button -->
            <Button onclick={() => handleAddClick(integration)}>
              Add Integration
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
</div>

<!-- Configuration Modal -->
<Dialog bind:open={isModalOpen}>
  <DialogContent class="max-h-[80vh] max-w-2xl overflow-y-auto">
    {#if selectedIntegration}
      <DialogHeader>
        <DialogTitle>{selectedIntegration.name}</DialogTitle>
        <DialogDescription>
          Configure your {selectedIntegration.name} integration
        </DialogDescription>
      </DialogHeader>

      <DynamicIntegrationForm
        controlFlow={selectedIntegration.controlFlow}
        onSubmit={handleDynamicFormSubmit}
        onCancel={handleModalCancel}
      />
    {/if}
  </DialogContent>
</Dialog>
