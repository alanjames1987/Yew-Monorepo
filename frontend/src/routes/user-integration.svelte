<script lang="ts">
  import type { IntegrationFormField } from '$lib/integration-form';
  import { onMount } from 'svelte';
  import {
    getLiveRouteParam,
    followRouteQuery,
    updateRouteQuery,
  } from '$lib/url';
  import { toast } from 'svelte-sonner';
  import {
    Eye,
    AlertTriangle,
    RefreshCw,
    Pencil,
    Check,
    X,
    Trash2,
    Settings,
  } from 'lucide-svelte';

  import { Button } from '$lib/components/ui/button';
  import IconButton from '$lib/components/IconButton.svelte';
  import { Input } from '$lib/components/ui/input';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import { SidebarTrigger } from '$lib/components/ui/sidebar';
  import { Toaster } from '$lib/components/ui/sonner';
  import * as Pagination from '$lib/components/ui/pagination';
  import * as AlertDialog from '$lib/components/ui/alert-dialog';
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
  } from '$lib/components/ui/select';
  import { config } from '$lib/config';
  import { apiRequest, readAll, type ApiOne } from '$lib/resource';
  import { authenticatedFetch } from '$lib/api';
  import { getIntegrationStatusBadge } from '$lib/integration-status';

  // Types

  // User integration configuration data from /v1/user-integration
  interface UserIntegration {
    id: string;
    userId: string;
    integrationDomain: string;
    name: string | null;
    config: Record<string, unknown>;
    status: 'active' | 'inactive' | 'error';
    lastSyncAt: string | null;
    nextSyncAt: string | null;
    syncState: Record<string, unknown>;
    syncStatus: 'active' | 'paused' | 'error' | 'reauth_required';
    pollIntervalMinutes: number;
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
    controlFlow: IntegrationFormField[];
    authType?: 'oauth' | 'credentials';
  }

  interface Person {
    id: string;
    name: string;
    email: string;
  }

  // Combined data for display
  interface UserIntegrationDisplay {
    // From user-integration
    id: string;
    userId: string;
    integrationDomain: string;
    config: Record<string, unknown>;
    syncStatus: 'active' | 'paused' | 'error' | 'reauth_required';
    createdAt: string;
    updatedAt: string;

    // User-supplied label, raw (nullable) - seeds the rename input.
    customName: string | null;

    // From integration manifest
    name: string;
    description: string;
    version: string;
    icon: string; // Constructed URL

    // Reauth-specific
    reauthUrl: string | null;
    // OAuth is fixed by re-authenticating; anything else (a token or
    // password) by updating its credentials on the integration's page
    signsInWithOAuth: boolean;
  }

  // Component state
  let integrations = $state<UserIntegrationDisplay[]>([]);
  let isLoading = $state(false);
  let integrationToDelete = $state<UserIntegrationDisplay | null>(null);
  let isDeletingId = $state<string | null>(null);
  let fetchingReauthId = $state<string | null>(null);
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

  // domain -> catalog name, kept around so a rename's fallback label can be
  // recomputed without refetching the integration manifests.
  let manifestNameByDomain = $state<Record<string, string>>({});

  // Whose integrations to show. Everyone in the organization can see each
  // other's; the page starts with just the signed-in user. The choice lives
  // in the URL (?users=id,id) so a reload keeps it.
  let me = $state<string | null>(null);
  let people = $state<Person[]>([]);
  let selectedUserIds = $state<string[]>([]);

  function nameOf(userId: string): string {
    const person = people.find((p) => p.id === userId);
    return person?.name || person?.email || 'Unknown';
  }

  const selectionLabel = $derived.by(() => {
    if (selectedUserIds.length === 0) return 'Choose people';
    if (selectedUserIds.length === people.length && people.length > 1) {
      return 'Everyone';
    }
    const names = selectedUserIds.map((id) => (id === me ? 'You' : nameOf(id)));
    return names.length <= 2
      ? names.join(', ')
      : `${names[0]} and ${names.length - 1} others`;
  });

  // Members of the caller's organization, with "You" first
  async function fetchPeople() {
    const organizations = await readAll<{ id: string; isDefault: boolean }>(
      'organization',
    );
    const organization =
      organizations.find((o) => o.isDefault) ?? organizations[0];
    if (!organization) return;
    const [memberships, users] = await Promise.all([
      readAll<{ userId: string }>('organization-user', {
        organizationId: organization.id,
      }),
      readAll<Person>('user'),
    ]);
    const memberIds = new Set(memberships.map((m) => m.userId));
    people = users
      .filter((u) => memberIds.has(u.id))
      .sort((a, b) =>
        a.id === me
          ? -1
          : b.id === me
            ? 1
            : (a.name || a.email).localeCompare(b.name || b.email),
      );
  }

  function handleSelectionChange(userIds: string[]) {
    selectedUserIds = userIds;
    currentPage = 1;
    const isOnlyMe = userIds.length === 1 && userIds[0] === me;
    updateRouteQuery({
      inUserIds: isOnlyMe ? null : userIds.join(',') || 'none',
      users: null,
      page: null,
    });
    fetchIntegrations();
  }

  // Rename state - one integration editable at a time
  let editingId = $state<string | null>(null);
  let editingName = $state('');
  let isSavingRename = $state(false);

  // handlers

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
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-integration/${integrationId}`,
        {
          method: 'DELETE',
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
   * handleReauthClick - Fetches reauth URL and redirects
   */
  async function handleReauthClick(integration: UserIntegrationDisplay) {
    if (fetchingReauthId !== null) return;

    fetchingReauthId = integration.id;

    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-integration/${integration.id}/reauth-url`,
        {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        },
      );

      if (!response.ok) {
        toast.error('Error', {
          description: 'Failed to get re-authentication URL. Please try again.',
        });
        return;
      }

      const data = await response.json();

      if (data.url) {
        // Redirect to OAuth URL
        window.location.href = data.url;
      } else {
        toast.error('Error', {
          description: 'Invalid response from server.',
        });
      }
    } catch (error) {
      console.error('Failed to get reauth URL:', error);
      toast.error('Error', {
        description: 'Failed to get re-authentication URL. Please try again.',
      });
    } finally {
      fetchingReauthId = null;
    }
  }

  /**
   * startRename / cancelRename / saveRename - Inline rename of an
   * integration's user-supplied label.
   */
  function startRename(integration: UserIntegrationDisplay) {
    editingId = integration.id;
    editingName = integration.customName || '';
  }

  function cancelRename() {
    editingId = null;
    editingName = '';
  }

  async function saveRename(integration: UserIntegrationDisplay) {
    isSavingRename = true;

    try {
      const trimmed = editingName.trim();
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-integration/${integration.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: trimmed === '' ? null : trimmed }),
        },
      );

      if (!response.ok) {
        throw new Error('Failed to rename integration');
      }

      const data = await response.json();
      const newCustomName: string | null = data.result.name;

      integrations = integrations.map((i) =>
        i.id === integration.id
          ? {
              ...i,
              customName: newCustomName,
              name:
                newCustomName ||
                manifestNameByDomain[i.integrationDomain] ||
                i.integrationDomain,
            }
          : i,
      );

      editingId = null;
      editingName = '';
    } catch (error) {
      console.error('Failed to rename integration:', error);
      toast.error('Error', {
        description: 'Failed to save the new name. Please try again.',
      });
    } finally {
      isSavingRename = false;
    }
  }

  function handleRenameKeydown(
    event: KeyboardEvent,
    integration: UserIntegrationDisplay,
  ) {
    if (event.key === 'Enter') {
      saveRename(integration);
    } else if (event.key === 'Escape') {
      cancelRename();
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

  /** The people whose integrations the address asks for. */
  function readSelectedUserIds(): string[] {
    // `users=` is the old name, still read so old links work
    const usersParam =
      getLiveRouteParam('inUserIds') ?? getLiveRouteParam('users');
    if (usersParam === null) {
      return me ? [me] : [];
    }
    const known = new Set(people.map((p) => p.id));
    return usersParam.split(',').filter((id) => known.has(id) || id === me);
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
    const { page, query } = readRouteState();
    const userIds = readSelectedUserIds();
    if (
      page === currentPage &&
      query === searchQuery &&
      userIds.join(',') === selectedUserIds.join(',')
    ) {
      return;
    }
    clearTimeout(searchTimer);
    currentPage = page;
    searchQuery = query;
    searchText = query;
    selectedUserIds = userIds;
    fetchIntegrations();
  }

  /**
   * fetchIntegrations - Fetches integrations from API
   */
  async function fetchIntegrations() {
    if (selectedUserIds.length === 0) {
      // Also drops any request still on its way
      latestRequest++;
      isLoading = false;
      integrations = [];
      totalItems = 0;
      totalPages = 1;
      return;
    }

    isLoading = true;
    const request = ++latestRequest;

    try {
      // Step 1: Fetch user integrations with pagination, by name
      const skip = (currentPage - 1) * itemsPerPage;
      const query = new URLSearchParams({
        skip: String(skip),
        limit: String(itemsPerPage),
        sortKey: 'name',
        sortValue: 'asc',
      });
      if (searchQuery) {
        query.set('q', searchQuery);
      }
      for (const userId of selectedUserIds) {
        query.append('inUserIds', userId);
      }
      const userIntegrationsResponse = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-integration?${query}`,
        {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        },
      );

      if (!userIntegrationsResponse.ok) {
        throw new Error('Failed to fetch user integrations');
      }

      const userIntegrationsData = await userIntegrationsResponse.json();
      if (request !== latestRequest) {
        return;
      }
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
      const integrationsResponse = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/integration?${domainsQuery}`,
        {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        },
      );

      if (!integrationsResponse.ok) {
        throw new Error('Failed to fetch integration manifests');
      }

      const integrationsData = await integrationsResponse.json();
      if (request !== latestRequest) {
        return;
      }
      const integrationManifests: IntegrationManifest[] =
        integrationsData.results;

      // Step 4: Create lookup map for integration manifests by domain
      const manifestMap = new Map<string, IntegrationManifest>();
      integrationManifests.forEach((manifest) => {
        manifestMap.set(manifest.domain, manifest);
      });
      manifestNameByDomain = {
        ...manifestNameByDomain,
        ...Object.fromEntries(
          integrationManifests.map((m) => [m.domain, m.name]),
        ),
      };

      // Step 5: Combine data
      integrations = userIntegrations.map((ui) => {
        const manifest = manifestMap.get(ui.integrationDomain);

        return {
          // From user-integration
          id: ui.id,
          userId: ui.userId,
          integrationDomain: ui.integrationDomain,
          config: ui.config,
          syncStatus: ui.syncStatus,
          createdAt: ui.createdAt,
          updatedAt: ui.updatedAt,
          customName: ui.name,

          // From integration manifest (with fallbacks)
          name: ui.name || manifest?.name || ui.integrationDomain,
          description: manifest?.description || 'No description available',
          version: manifest?.version || 'Unknown',
          icon: `${config.BACKEND_URL}/v1/integration/${ui.integrationDomain}/icon.png`,

          // Reauth-specific
          reauthUrl: null,
          signsInWithOAuth: manifest?.authType === 'oauth',
        };
      });
    } catch (error) {
      console.error('Failed to fetch integrations:', error);
      // Could add toast notification here
    } finally {
      if (request === latestRequest) {
        isLoading = false;
      }
    }
  }

  // lifecycle

  onMount(async () => {
    // Read URL query parameters
    const urlParams = new URLSearchParams(window.location.search);
    const success = urlParams.get('success');
    const error = urlParams.get('error');
    const message = urlParams.get('message');

    // Page and search from the address
    const routeState = readRouteState();
    currentPage = routeState.page;
    searchQuery = routeState.query;
    searchText = routeState.query;

    // Handle post-reauth redirect messages
    if (success === 'true' && message) {
      toast.success('Success', {
        description: decodeURIComponent(message),
      });

      // Clean up URL parameters
      urlParams.delete('success');
      urlParams.delete('message');
      const newUrl = `${window.location.pathname}${urlParams.toString() ? '?' + urlParams.toString() : ''}${window.location.hash}`;
      window.history.replaceState({}, '', newUrl);
    } else if (error === 'true' && message) {
      toast.error('Error', {
        description: decodeURIComponent(message),
      });

      // Clean up URL parameters
      urlParams.delete('error');
      urlParams.delete('message');
      const newUrl = `${window.location.pathname}${urlParams.toString() ? '?' + urlParams.toString() : ''}${window.location.hash}`;
      window.history.replaceState({}, '', newUrl);
    }

    try {
      const meData = await apiRequest<ApiOne<{ id: string }>>('user/me');
      me = meData.result.id;
      await fetchPeople();
    } catch (error) {
      console.error('Failed to load people:', error);
      toast.error('Error', {
        description: 'Failed to load the people in your organization.',
      });
    }

    selectedUserIds = readSelectedUserIds();

    await fetchIntegrations();
  });

  $effect(() => {
    const stopListening = followRouteQuery(handleRouteQueryChange);
    return () => {
      stopListening();
      clearTimeout(searchTimer);
    };
  });
</script>

<div class="bg-background min-h-screen">
  <div class="text-foreground mx-auto max-w-4xl p-6">
    <!-- Header -->
    <header class="mb-8">
      <h1 class="text-3xl font-bold tracking-tight md:text-4xl">
        User Integrations
      </h1>
      <p class="text-muted-foreground mt-2">
        Data sources connected by people in your organization.
      </p>
    </header>

    <div class="mb-6 flex flex-wrap items-center gap-3">
      <span class="text-muted-foreground text-sm" id="integration-people-label"
        >Showing</span
      >
      <Select
        type="multiple"
        value={selectedUserIds}
        onValueChange={handleSelectionChange}
      >
        <SelectTrigger
          class="w-full sm:w-72"
          aria-labelledby="integration-people-label"
          data-testid="integration-people-select"
        >
          <span class="truncate">{selectionLabel}</span>
        </SelectTrigger>
        <SelectContent>
          {#each people as person (person.id)}
            <SelectItem
              value={person.id}
              label={person.id === me
                ? `You (${person.name || person.email})`
                : person.name || person.email}
            />
          {/each}
        </SelectContent>
      </Select>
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
          {selectedUserIds.length === 0
            ? 'Choose someone to see their integrations'
            : searchQuery
              ? `No integrations match "${searchQuery}"`
              : 'No integrations available'}
        </p>
      </div>

      <!-- Integration List -->
    {:else}
      <ul class="space-y-0">
        {#each integrations as integration (integration.id)}
          {@const statusBadge = getIntegrationStatusBadge(
            integration.syncStatus,
          )}
          <li class="border-border border-b">
            <!-- Warning Banner for reauth_required -->
            {#if integration.syncStatus === 'reauth_required'}
              <div
                class="flex items-start gap-3 bg-yellow-50 py-3 text-yellow-800 dark:bg-yellow-950/20 dark:text-yellow-200"
              >
                <AlertTriangle class="mt-0.5 h-5 w-5 flex-shrink-0" />
                <div class="flex-1">
                  <p class="text-sm font-semibold">
                    {integration.signsInWithOAuth
                      ? 'Re-authentication Required'
                      : 'Credentials Need Updating'}
                  </p>
                  <p class="mt-1 text-xs opacity-90">
                    {#if integration.signsInWithOAuth}
                      This integration requires re-authentication. Your
                      credentials may have expired or been revoked. Click
                      "Re-authenticate" to restore access.
                    {:else}
                      The saved credentials stopped working. They may have
                      expired, been revoked, or be missing a permission. Click
                      "Update Credentials" to change them.
                    {/if}
                  </p>
                </div>
              </div>
            {/if}

            <!-- Integration Info -->
            <!-- Stacked below sm: so the action buttons wrap under the
                 integration details instead of being squeezed into the
                 same row on narrow viewports. See Trello card WW8V8lxx. -->
            <div
              class="hover:bg-accent/50 flex flex-col gap-4 py-4 transition-colors sm:flex-row sm:items-center sm:justify-between"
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
                  <div class="flex items-center gap-2">
                    {#if editingId === integration.id}
                      <Input
                        bind:value={editingName}
                        placeholder={manifestNameByDomain[
                          integration.integrationDomain
                        ] || integration.integrationDomain}
                        class="h-8 max-w-xs"
                        onkeydown={(e) => handleRenameKeydown(e, integration)}
                        autofocus
                      />
                      <Button
                        size="icon"
                        variant="ghost"
                        class="h-8 w-8"
                        disabled={isSavingRename}
                        onclick={() => saveRename(integration)}
                        aria-label="Save name"
                      >
                        <Check class="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        class="h-8 w-8"
                        disabled={isSavingRename}
                        onclick={cancelRename}
                        aria-label="Cancel"
                      >
                        <X class="h-4 w-4" />
                      </Button>
                    {:else}
                      <h2 class="text-foreground text-lg font-semibold">
                        {integration.name}
                      </h2>
                      <Button
                        size="icon"
                        variant="ghost"
                        class="h-6 w-6"
                        onclick={() => startRename(integration)}
                        aria-label="Rename"
                      >
                        <Pencil class="h-3.5 w-3.5" />
                      </Button>
                    {/if}
                    <span
                      class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium {statusBadge.classes}"
                    >
                      {statusBadge.icon}
                      {statusBadge.text}
                    </span>
                    {#if integration.syncStatus === 'reauth_required'}
                      <span
                        class="inline-flex items-center gap-1 rounded-full bg-yellow-100 px-2 py-0.5 text-xs font-medium text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-200"
                      >
                        <AlertTriangle class="h-3 w-3" />
                        Action Required
                      </span>
                    {/if}
                  </div>
                  <p class="text-muted-foreground text-sm">
                    {integration.description}
                  </p>
                  <div class="text-muted-foreground flex gap-2 text-xs">
                    {#if integration.userId !== me}
                      <span>Owned by {nameOf(integration.userId)}</span>
                      <span aria-hidden="true">·</span>
                    {/if}
                    <span>Version {integration.version}</span>
                  </div>
                </div>
              </div>

              <!-- Right: Action buttons -->
              <div class="flex flex-wrap gap-2">
                {#if integration.syncStatus === 'reauth_required' && integration.userId === me && !integration.signsInWithOAuth}
                  <IconButton
                    label="Update Credentials"
                    href={`/#/user-integration/${integration.id}`}
                    class="bg-yellow-600 hover:bg-yellow-700"
                  >
                    <Settings class="h-4 w-4" />
                  </IconButton>
                {:else if integration.syncStatus === 'reauth_required' && integration.userId === me}
                  <IconButton
                    label="Re-authenticate"
                    onclick={() => handleReauthClick(integration)}
                    disabled={fetchingReauthId !== null}
                    class="bg-yellow-600 hover:bg-yellow-700"
                  >
                    <RefreshCw
                      class="h-4 w-4 {fetchingReauthId === integration.id
                        ? 'animate-spin'
                        : ''}"
                    />
                  </IconButton>
                {:else if integration.syncStatus === 'reauth_required'}
                  <!-- Re-authenticating connects the clicker's own account, so
                       only the owner may. It's aria-disabled rather than
                       disabled so it still gets hover and focus for the
                       tooltip. -->
                  <IconButton
                    label={integration.signsInWithOAuth
                      ? 'Re-authenticate'
                      : 'Update Credentials'}
                    tooltip={integration.signsInWithOAuth
                      ? 'Re-authentication can only be done by the user who set up the integration.'
                      : 'Only the user who set up the integration can update its credentials.'}
                    aria-disabled="true"
                    data-testid="reauth-owner-only"
                    class="cursor-not-allowed bg-yellow-600 hover:bg-yellow-600 aria-disabled:pointer-events-auto"
                    onclick={(event: MouseEvent) => event.preventDefault()}
                  >
                    <RefreshCw class="h-4 w-4" />
                  </IconButton>
                {/if}
                <!-- Always available: some changes (like attaching an
                     embedding config) don't need re-authentication first. -->
                <IconButton
                  label="View Details"
                  href={`/#/user-integration/${integration.id}`}
                >
                  <Eye class="h-4 w-4" />
                </IconButton>
                <IconButton
                  label="Remove Integration"
                  variant="destructive"
                  onclick={() => handleRemoveClick(integration)}
                  disabled={isDeletingId !== null}
                >
                  <Trash2 class="h-4 w-4" />
                </IconButton>
              </div>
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
