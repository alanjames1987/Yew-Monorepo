<script lang="ts">
  import type {
    IntegrationFormData,
    IntegrationFormField,
  } from '$lib/integration-form';
  import { onMount } from 'svelte';
  import {
    getLiveRouteParam,
    onRouteQueryChange,
    updateRouteQuery,
  } from '$lib/url';
  import { toast } from 'svelte-sonner';

  import IconButton from '$lib/components/IconButton.svelte';
  import { Input } from '$lib/components/ui/input';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
  } from '$lib/components/ui/dialog';
  import * as Pagination from '$lib/components/ui/pagination';
  import * as AlertDialog from '$lib/components/ui/alert-dialog';
  import { Toaster } from '$lib/components/ui/sonner';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import Settings from '@lucide/svelte/icons/settings';

  import DynamicIntegrationForm from '$lib/components/integration/DynamicIntegrationForm.svelte';
  import IntegrationAvailabilityNotice from '$lib/components/IntegrationAvailabilityNotice.svelte';
  import IntegrationManifestNotice from '$lib/components/IntegrationManifestNotice.svelte';
  import type {
    IntegrationAvailability,
    IntegrationNotice,
  } from '$lib/integration-availability';

  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';

  // Types
  interface Integration {
    domain: string;
    name: string;
    icon: string;
    description: string;
    version: string;
    controlFlow: IntegrationFormField[];
    // Field schema for the per-user integration-type config modal (e.g. Gmail's
    // Google OAuth clientId/clientSecret). Undefined for integrations with no
    // type-level config.
    configFlow?: IntegrationFormField[];
    // Whether it can run on this install (the backend's checkAvailability()).
    availability?: IntegrationAvailability;
    // Optional note from the manifest, e.g. "For testing only".
    notice?: IntegrationNotice;
  }

  // Component state
  let integrations = $state<Integration[]>([]);
  let isLoading = $state(false);
  let isModalOpen = $state(false);
  let selectedIntegration = $state<Integration | null>(null);
  // Optional user-supplied name for the integration being created. Flows to the
  // POST body for credential integrations, and to the OAuth authorize link
  // (as ?name=) for OAuth integrations.
  let newIntegrationName = $state('');

  // Configure Integration (per-user integration-type config) modal state
  let isConfigModalOpen = $state(false);
  let configIntegration = $state<Integration | null>(null);
  let existingConfigId = $state<string | null>(null);

  // Map of integrationDomain -> existing integration-config (id + configured),
  // so the list can gate the Add button and swap Configure -> Reconfigure.
  let configByDomain = $state<
    Record<string, { id: string; configured: boolean }>
  >({});

  // Reconfigure confirmation (AlertDialog) state
  let isReconfirmOpen = $state(false);
  let reconfigureIntegration = $state<Integration | null>(null);
  let currentPage = $state(1);
  let totalPages = $state(1);
  let totalItems = $state(0);
  let itemsPerPage = $state(10);

  // Search: `searchText` is the box, `searchQuery` the search that's shown.
  // The box waits a moment after typing before searching.
  const SEARCH_DELAY_MS = 300;
  let searchText = $state('');
  let searchQuery = $state('');
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  // Only the newest request may update the list, so a slow answer to an old
  // search can't replace a newer one
  let latestRequest = 0;

  // handlers

  /**
   * handleModalCancel - Closes modal and clears state
   */
  function handleModalCancel() {
    isModalOpen = false;
    selectedIntegration = null;
    newIntegrationName = '';
  }

  /**
   * handleAddClick - Opens modal to configure integration
   */
  function handleAddClick(integration: Integration) {
    selectedIntegration = integration;
    newIntegrationName = '';
    isModalOpen = true;
  }

  /**
   * handleConfigureClick - Opens the per-user integration-type config modal and
   * loads any existing config so we know whether to create or update it.
   */
  async function handleConfigureClick(integration: Integration) {
    configIntegration = integration;
    existingConfigId = null;
    isConfigModalOpen = true;

    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/integration-config?inIntegrationDomains[]=${encodeURIComponent(
          integration.domain,
        )}&limit=1`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );
      if (response.ok) {
        const data = await response.json();
        existingConfigId = data.results?.[0]?.id ?? null;
      }
    } catch (error) {
      console.error('Failed to load integration config:', error);
    }
  }

  /**
   * handleConfigCancel - Closes the config modal and clears state
   */
  function handleConfigCancel() {
    isConfigModalOpen = false;
    configIntegration = null;
    existingConfigId = null;
  }

  /**
   * handleConfigSubmit - Creates or updates the per-user integration-type config
   */
  async function handleConfigSubmit(formData: IntegrationFormData) {
    if (!configIntegration) return;

    try {
      const credentials = { ...formData };

      const response = existingConfigId
        ? await authenticatedFetch(
            `${config.BACKEND_URL}/v1/integration-config/${existingConfigId}`,
            {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ credentials }),
            },
          )
        : await authenticatedFetch(
            `${config.BACKEND_URL}/v1/integration-config`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                integrationDomain: configIntegration.domain,
                credentials,
              }),
            },
          );

      if (!response.ok) {
        throw new Error('Failed to save configuration');
      }

      toast.success('Success', {
        description: `${configIntegration.name} configuration saved`,
      });

      await fetchIntegrationConfigs();
      handleConfigCancel();
    } catch (error) {
      console.error('Failed to save integration config:', error);
      toast.error('Error', {
        description: 'Failed to save configuration. Please try again.',
      });
    }
  }

  /**
   * handleReconfigureClick - Opens the reconfigure confirmation dialog.
   */
  function handleReconfigureClick(integration: Integration) {
    reconfigureIntegration = integration;
    isReconfirmOpen = true;
  }

  /**
   * handleReconfirm - Confirms reconfiguration: closes the warning and opens
   * the edit modal.
   */
  function handleReconfirm() {
    const integration = reconfigureIntegration;
    isReconfirmOpen = false;
    reconfigureIntegration = null;
    // Defer opening the edit modal until the alert dialog has closed, so the
    // two overlays don't fight over focus.
    if (integration) {
      setTimeout(() => handleConfigureClick(integration), 0);
    }
  }

  /**
   * handleDynamicFormSubmit - Submits integration configuration
   */
  async function handleDynamicFormSubmit(formData: IntegrationFormData) {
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
            integrationDomain: selectedIntegration.domain,
            credentials,
            ...(newIntegrationName.trim()
              ? { name: newIntegrationName.trim() }
              : {}),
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
    updateRouteQuery({ page: newPage > 1 ? newPage : null });
    fetchIntegrations();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** Waits for typing to pause, then searches from the first page. */
  function handleSearchInput(value: string) {
    searchText = value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const query = value.trim();
      if (query === searchQuery) {
        return;
      }
      searchQuery = query;
      currentPage = 1;
      updateRouteQuery({ q: query || null, page: null });
      fetchIntegrations();
    }, SEARCH_DELAY_MS);
  }

  /** The page and search the address asks for. */
  function readRouteState(): { page: number; query: string } {
    const page = parseInt(getLiveRouteParam('page') ?? '', 10);
    return {
      page: !isNaN(page) && page > 0 ? page : 1,
      query: (getLiveRouteParam('q') ?? '').trim(),
    };
  }

  /**
   * Shows what the address asks for, when it changed without this page
   * being opened again: an edited address, back or forward.
   */
  function handleRouteQueryChange() {
    if (!/^#\/integration(\?|$)/.test(window.location.hash)) {
      return;
    }
    const { page, query } = readRouteState();
    if (page === currentPage && query === searchQuery) {
      return;
    }
    clearTimeout(searchTimer);
    currentPage = page;
    searchQuery = query;
    searchText = query;
    fetchIntegrations();
  }

  /**
   * fetchIntegrations - Fetches integrations from API
   */
  async function fetchIntegrations() {
    isLoading = true;
    const request = ++latestRequest;

    try {
      const skip = (currentPage - 1) * itemsPerPage;
      const query = new URLSearchParams({
        skip: String(skip),
        limit: String(itemsPerPage),
      });
      if (searchQuery) {
        query.set('q', searchQuery);
      }
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/integration?${query}`,
        {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        },
      );

      if (!response.ok) {
        throw new Error('Failed to fetch integrations');
      }

      const data = await response.json();
      if (request !== latestRequest) {
        return;
      }

      integrations = data.results;
      totalPages = Math.ceil(data.pagination.total / itemsPerPage);
      totalItems = data.pagination.total;
    } catch (error) {
      console.error('Failed to fetch integrations:', error);
      toast.error('Error', {
        description: 'Failed to load integrations. Please try again.',
      });
    } finally {
      if (request === latestRequest) {
        isLoading = false;
      }
    }
  }

  /**
   * fetchIntegrationConfigs - Loads the user's integration-type configs so the
   * list can gate the Add button and show Configure vs Reconfigure.
   */
  async function fetchIntegrationConfigs() {
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/integration-config?limit=100`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );
      if (!response.ok) return;
      const data = await response.json();
      const map: Record<string, { id: string; configured: boolean }> = {};
      for (const row of data.results ?? []) {
        map[row.integrationDomain] = { id: row.id, configured: row.configured };
      }
      configByDomain = map;
    } catch (error) {
      console.error('Failed to load integration configs:', error);
    }
  }

  // lifecycle

  onMount(async () => {
    // Read URL query parameters
    const urlParams = new URLSearchParams(window.location.search);

    // Check for OAuth error messages (errors redirect here)
    const error = urlParams.get('error');
    const message = urlParams.get('message');

    if (error === 'true' && message) {
      toast.error('Error', {
        description: decodeURIComponent(message),
      });
    }

    // Page and search from the address
    const { page, query } = readRouteState();
    currentPage = page;
    searchQuery = query;
    searchText = query;

    await Promise.all([fetchIntegrations(), fetchIntegrationConfigs()]);
  });

  $effect(() => {
    const stopListening = onRouteQueryChange(handleRouteQueryChange);
    return () => {
      stopListening();
      clearTimeout(searchTimer);
    };
  });
</script>

<Toaster />

<div class="bg-background min-h-screen">
  <div class="text-foreground mx-auto max-w-4xl p-6">
    <!-- Header -->
    <header class="mb-8">
      <h1
        class="text-3xl font-bold tracking-tight md:text-4xl"
        data-tutorial-anchor="integration-title"
      >
        Integrations
      </h1>
      <p class="text-muted-foreground mt-2">
        Connect data sources to search through your content
      </p>
    </header>

    <div class="mb-6">
      <Input
        type="search"
        placeholder="Search integrations"
        aria-label="Search integrations"
        class="w-full sm:w-72"
        value={searchText}
        oninput={(event) => handleSearchInput(event.currentTarget.value)}
      />
    </div>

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
        <p class="text-muted-foreground text-lg">
          {searchQuery
            ? `No integrations match "${searchQuery}"`
            : 'No integrations available'}
        </p>
      </div>

      <!-- Integration List -->
    {:else}
      <ul class="space-y-0">
        {#each integrations as integration (integration.domain)}
          {@const hasConfigFlow =
            !!integration.configFlow && integration.configFlow.length > 0}
          {@const isConfigured = !!configByDomain[integration.domain]}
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

            <!-- Right: action buttons -->
            <div class="flex flex-shrink-0 items-center gap-2">
              {#if hasConfigFlow && !isConfigured}
                <!-- Not configured yet: the integration can't be added until
                     its credentials are configured, so hide "Add". -->
                <IconButton
                  label="Configure Integration"
                  onclick={() => handleConfigureClick(integration)}
                >
                  <Settings class="h-4 w-4" />
                </IconButton>
              {:else}
                {#if hasConfigFlow && isConfigured}
                  <IconButton
                    label="Reconfigure Integration"
                    onclick={() => handleReconfigureClick(integration)}
                  >
                    <Pencil class="h-4 w-4" />
                  </IconButton>
                {/if}
                <IconButton
                  label="Add Integration"
                  onclick={() => handleAddClick(integration)}
                >
                  <Plus class="h-4 w-4" />
                </IconButton>
              {/if}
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

<!-- Add Integration Modal (creates a user_integration) -->
<Dialog bind:open={isModalOpen}>
  <DialogContent class="max-h-[80vh] max-w-2xl overflow-y-auto">
    {#if selectedIntegration}
      <DialogHeader>
        <DialogTitle>{selectedIntegration.name}</DialogTitle>
        <DialogDescription>
          Configure your {selectedIntegration.name} integration
        </DialogDescription>
      </DialogHeader>

      <IntegrationAvailabilityNotice
        availability={selectedIntegration.availability}
      />
      <IntegrationManifestNotice notice={selectedIntegration.notice} />

      <div class="mb-4 space-y-2">
        <label class="text-sm font-medium" for="integration-name">Name</label>
        <Input
          id="integration-name"
          bind:value={newIntegrationName}
          placeholder="Optional name for this integration"
        />
        <p class="text-muted-foreground text-xs">
          A label to help you identify this integration. Leave blank to use a
          default.
        </p>
      </div>

      <p class="text-muted-foreground mb-4 text-xs">
        Embedding configs with Always Apply turned on are attached to this
        integration automatically, so its content is embedded for vector search.
      </p>

      <DynamicIntegrationForm
        controlFlow={selectedIntegration.controlFlow}
        onSubmit={handleDynamicFormSubmit}
        onCancel={handleModalCancel}
        linkQueryParams={{ name: newIntegrationName.trim() }}
      />
    {/if}
  </DialogContent>
</Dialog>

<!-- Configure Integration Modal (per-user integration-type config) -->
<Dialog bind:open={isConfigModalOpen}>
  <DialogContent class="max-h-[80vh] max-w-2xl overflow-y-auto">
    {#if configIntegration}
      <DialogHeader>
        <DialogTitle>Configure {configIntegration.name}</DialogTitle>
        <DialogDescription>
          Enter your {configIntegration.name} credentials. These are required before
          you can connect {configIntegration.name}.
        </DialogDescription>
      </DialogHeader>

      {#if configIntegration.configFlow}
        <DynamicIntegrationForm
          controlFlow={configIntegration.configFlow}
          onSubmit={handleConfigSubmit}
          onCancel={handleConfigCancel}
          submitLabel={existingConfigId
            ? 'Update Configuration'
            : 'Save Configuration'}
          submittingLabel="Saving..."
        />
      {/if}
    {/if}
  </DialogContent>
</Dialog>

<!-- Reconfigure confirmation -->
<AlertDialog.Root bind:open={isReconfirmOpen}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Reconfigure This Integration?</AlertDialog.Title>
      <AlertDialog.Description>
        Reconfiguring replaces this integration's credentials. Anyone using it
        will be forced to re-authenticate before it can sync again. Are you sure
        you want to continue?
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action onclick={handleReconfirm}>
        Yes - Reconfigure
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
