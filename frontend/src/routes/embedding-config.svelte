<script lang="ts">
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';
  import { Pencil, Check, X, Plus, Trash2, Link2, Star } from 'lucide-svelte';

  import { Button } from '$lib/components/ui/button';
  import IconButton from '$lib/components/IconButton.svelte';
  import { Input } from '$lib/components/ui/input';
  import { PasswordInput } from '$lib/components/ui/password-input';
  import { Label } from '$lib/components/ui/label';
  import { Checkbox } from '$lib/components/ui/checkbox';
  import { Switch } from '$lib/components/ui/switch';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import { Toaster } from '$lib/components/ui/sonner';
  import * as Card from '$lib/components/ui/card';
  import * as Dialog from '$lib/components/ui/dialog';
  import * as AlertDialog from '$lib/components/ui/alert-dialog';
  import * as Pagination from '$lib/components/ui/pagination';
  import * as Tooltip from '$lib/components/ui/tooltip';
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
  } from '$lib/components/ui/select';
  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';
  import { UserOrganizations } from '$lib/organizations.svelte';
  import OrganizationSelect from '$lib/components/OrganizationSelect.svelte';

  // Types

  interface EmbeddingConfigResult {
    id: string;
    organizationId: string;
    createdByUserId: string;
    provider: string;
    name: string | null;
    model: string;
    baseUrl: string | null;
    chunkSize: number | null;
    chunkOverlap: number | null;
    dimension: number | null;
    alwaysApply: boolean;
    createdAt: string;
    updatedAt: string;
  }

  interface UserIntegrationResult {
    id: string;
    integrationDomain: string;
    name: string | null;
  }

  interface IntegrationManifest {
    domain: string;
    name: string;
  }

  // Provider routing keys build-embeddings.ts actually supports - see
  // backend/src/v1/embedding-config/providers/build-embeddings.ts.
  const PROVIDERS = ['openai', 'ollama', 'voyage', 'google-genai', 'mistralai'];

  const INTEGRATIONS_PER_PAGE = 10;

  // Shared warning shown before ANY attach action, from either direction
  // (this page, or user-integration-by-id.svelte's mirror "Attach
  // Embedding Config" flow) - same text either way.
  const ATTACH_REINDEX_WARNING =
    'Attaching an embeddingConfig will reindex this integration. That may take some time.';

  // State

  let configs = $state<EmbeddingConfigResult[]>([]);
  let isLoading = $state(false);
  const organizations = new UserOrganizations();

  // The user's search default embedding config (from /v1/user-setting),
  // indicated with a star and settable per config. Search only - which
  // configs index an integration is set by attachments and Always Apply.
  let defaultConfigId = $state<string | null>(null);

  // Rename state - one config editable at a time
  let editingId = $state<string | null>(null);
  let editingName = $state('');
  let isSavingRename = $state(false);

  // Create dialog state
  let isCreateOpen = $state(false);
  let isCreating = $state(false);
  let createName = $state('');
  let createProvider = $state('ollama');
  let createModel = $state('');
  let createBaseUrl = $state('');
  let createApiKey = $state('');
  let createChunkSize = $state('1000');
  let createChunkOverlap = $state('150');
  let createAlwaysApply = $state(false);
  let createOrganizationId = $state('');

  // Ids of configs whose Always Apply toggle is mid-save
  let savingAlwaysApplyIds = $state<string[]>([]);

  // Delete confirmation state
  let configToDelete = $state<EmbeddingConfigResult | null>(null);
  let isDeleting = $state(false);

  // Attach-integrations picker + confirm-warning state
  let configForAttach = $state<EmbeddingConfigResult | null>(null);
  let isIntegrationPickerOpen = $state(false);
  let isLoadingIntegrations = $state(false);
  let availableIntegrations = $state<UserIntegrationResult[]>([]);
  let integrationPickerPage = $state(1);
  let integrationPickerTotalItems = $state(0);
  let integrationPickerTotalPages = $state(1);
  // domain -> display name/icon, same pattern as search.svelte's
  // integrationCatalog - fetched once per picker open, independent of
  // which page of availableIntegrations is currently shown.
  let integrationCatalog = $state<
    Record<string, { icon: string; name: string }>
  >({});
  let selectedIntegrationsToAttach = $state<UserIntegrationResult[]>([]);
  let isAttaching = $state(false);

  // Helpers

  function displayName(c: EmbeddingConfigResult): string {
    return c.name || c.model || c.provider;
  }

  function integrationInfo(i: UserIntegrationResult) {
    const catalogInfo = integrationCatalog[i.integrationDomain] || {
      name: i.integrationDomain,
      icon: `${config.BACKEND_URL}/v1/integration/${i.integrationDomain}/icon.png`,
    };
    return { ...catalogInfo, name: i.name || catalogInfo.name };
  }

  function isIntegrationSelected(id: string): boolean {
    return selectedIntegrationsToAttach.some((i) => i.id === id);
  }

  function toggleIntegrationSelected(i: UserIntegrationResult) {
    selectedIntegrationsToAttach = isIntegrationSelected(i.id)
      ? selectedIntegrationsToAttach.filter((x) => x.id !== i.id)
      : [...selectedIntegrationsToAttach, i];
  }

  function resetCreateForm() {
    createName = '';
    createProvider = 'ollama';
    createModel = '';
    createBaseUrl = '';
    createApiKey = '';
    createChunkSize = '1000';
    createChunkOverlap = '150';
    createAlwaysApply = false;
    createOrganizationId = organizations.defaultId;
  }

  function openCreate() {
    // A form left by Cancel keeps what was typed, the organization too
    if (!createOrganizationId) {
      createOrganizationId = organizations.defaultId;
    }
    isCreateOpen = true;
  }

  // Data

  async function fetchConfigs() {
    isLoading = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/embedding-config?limit=100`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );

      if (!response.ok) {
        throw new Error('Failed to fetch embedding configs');
      }

      const data = await response.json();
      configs = data.results;
    } catch (error) {
      console.error('Failed to fetch embedding configs:', error);
      toast.error('Error', {
        description: 'Failed to load embedding configs. Please try again.',
      });
    } finally {
      isLoading = false;
    }
  }

  // Default (user-setting) handlers

  async function fetchUserSetting() {
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-setting`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );
      if (!response.ok) return;
      const data = await response.json();
      defaultConfigId = data.result?.defaultSearchEmbeddingConfigId ?? null;
    } catch (error) {
      console.error('Failed to load user setting:', error);
    }
  }

  async function setAsDefault(c: EmbeddingConfigResult) {
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-setting`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ defaultSearchEmbeddingConfigId: c.id }),
        },
      );
      if (!response.ok) {
        throw new Error('Failed to set default');
      }
      defaultConfigId = c.id;
      toast.success('Search default updated', {
        description: `"${displayName(c)}" is now the embedding config your searches use by default.`,
      });
    } catch (error) {
      console.error('Failed to set default embedding config:', error);
      toast.error('Error', {
        description: 'Failed to set the default. Please try again.',
      });
    }
  }

  // Always Apply: attach this config to every integration added from now
  // on. Future only - toggling never changes existing attachments.
  async function setAlwaysApply(c: EmbeddingConfigResult, value: boolean) {
    savingAlwaysApplyIds = [...savingAlwaysApplyIds, c.id];
    // Optimistic, so a failed save below can flip the switch back.
    configs = configs.map((x) =>
      x.id === c.id ? { ...x, alwaysApply: value } : x,
    );
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/embedding-config/${c.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ alwaysApply: value }),
        },
      );
      if (!response.ok) {
        throw new Error('Failed to update Always Apply');
      }
      const data = await response.json();
      configs = configs.map((x) => (x.id === c.id ? data.result : x));
      toast.success(value ? 'Always Apply on' : 'Always Apply off', {
        description: value
          ? `"${displayName(c)}" will be attached to every integration you add from now on.`
          : `"${displayName(c)}" won't be attached to new integrations. Existing attachments are unchanged.`,
      });
    } catch (error) {
      console.error('Failed to update Always Apply:', error);
      configs = configs.map((x) =>
        x.id === c.id ? { ...x, alwaysApply: !value } : x,
      );
      toast.error('Error', {
        description: 'Failed to update Always Apply. Please try again.',
      });
    } finally {
      savingAlwaysApplyIds = savingAlwaysApplyIds.filter((id) => id !== c.id);
    }
  }

  // Rename handlers

  function startRename(c: EmbeddingConfigResult) {
    editingId = c.id;
    editingName = c.name || '';
  }

  function cancelRename() {
    editingId = null;
    editingName = '';
  }

  async function saveRename(id: string) {
    isSavingRename = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/embedding-config/${id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: editingName.trim() || undefined }),
        },
      );

      if (!response.ok) {
        throw new Error('Failed to rename embedding config');
      }

      const data = await response.json();
      configs = configs.map((c) => (c.id === id ? data.result : c));
      editingId = null;
      editingName = '';
    } catch (error) {
      console.error('Failed to rename embedding config:', error);
      toast.error('Error', {
        description: 'Failed to save the new name. Please try again.',
      });
    } finally {
      isSavingRename = false;
    }
  }

  function handleRenameKeydown(event: KeyboardEvent, id: string) {
    if (event.key === 'Enter') {
      saveRename(id);
    } else if (event.key === 'Escape') {
      cancelRename();
    }
  }

  // Create handlers

  async function handleCreateSubmit() {
    if (!createModel.trim()) {
      toast.error('Error', { description: 'Model is required.' });
      return;
    }
    const organizationId = organizations.forCreate(createOrganizationId);
    if (!organizationId) {
      toast.error('Error', {
        description: organizations.cannotCreateReason,
      });
      return;
    }

    isCreating = true;
    try {
      const body: {
        provider: string;
        model: string;
        name?: string;
        alwaysApply: boolean;
        baseUrl?: string;
        apiKey?: string;
        chunkSize?: number;
        chunkOverlap?: number;
        organizationId: string;
      } = {
        organizationId,
        provider: createProvider,
        model: createModel.trim(),
        name: createName.trim() || undefined,
        alwaysApply: createAlwaysApply,
      };
      if (createBaseUrl.trim()) {
        body.baseUrl = createBaseUrl.trim();
      }
      if (createApiKey.trim()) {
        body.apiKey = createApiKey.trim();
      }
      const chunkSize = parseInt(createChunkSize, 10);
      const chunkOverlap = parseInt(createChunkOverlap, 10);
      if (!isNaN(chunkSize)) body.chunkSize = chunkSize;
      if (!isNaN(chunkOverlap)) body.chunkOverlap = chunkOverlap;

      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/embedding-config`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
      );

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.message || 'Failed to create embedding config');
      }

      toast.success('Success', {
        description: 'Embedding config created.',
      });

      isCreateOpen = false;
      resetCreateForm();
      await fetchConfigs();
    } catch (error) {
      console.error('Failed to create embedding config:', error);
      toast.error('Error', {
        description:
          error instanceof Error
            ? error.message
            : 'Failed to create embedding config. Please try again.',
      });
    } finally {
      isCreating = false;
    }
  }

  // Delete handlers

  async function handleConfirmDelete() {
    if (!configToDelete) return;

    isDeleting = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/embedding-config/${configToDelete.id}`,
        { method: 'DELETE' },
      );

      if (!response.ok) {
        throw new Error('Failed to delete embedding config');
      }

      configs = configs.filter((c) => c.id !== configToDelete?.id);
      configToDelete = null;
    } catch (error) {
      console.error('Failed to delete embedding config:', error);
      toast.error('Error', {
        description: 'Failed to delete the embedding config. Please try again.',
      });
    } finally {
      isDeleting = false;
    }
  }

  // Attach-integrations handlers (mirror of user-integration-by-id.svelte's
  // "Attach Embedding Config" flow, starting from this side instead)

  async function fetchIntegrationPickerPage(page: number) {
    isLoadingIntegrations = true;
    try {
      const skip = (page - 1) * INTEGRATIONS_PER_PAGE;
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-integration?skip=${skip}&limit=${INTEGRATIONS_PER_PAGE}`,
        {},
      );
      if (!response.ok) {
        throw new Error('Failed to load integrations');
      }
      const data = await response.json();
      availableIntegrations = data.results;
      integrationPickerPage = page;
      integrationPickerTotalItems = data.pagination.total;
      integrationPickerTotalPages = Math.max(
        1,
        Math.ceil(data.pagination.total / INTEGRATIONS_PER_PAGE),
      );
    } catch (error) {
      toast.error('Failed to load integrations', {
        description: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      isLoadingIntegrations = false;
    }
  }

  async function handleOpenIntegrationPicker(c: EmbeddingConfigResult) {
    configForAttach = c;
    isIntegrationPickerOpen = true;
    selectedIntegrationsToAttach = [];

    // Catalog (name/icon per domain) - fetched independent of which
    // integrations the user has connected, same pattern as
    // search.svelte's integrationCatalog.
    authenticatedFetch(`${config.BACKEND_URL}/v1/integration?limit=100`, {})
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        const manifests: IntegrationManifest[] = data.results;
        const catalog: Record<string, { icon: string; name: string }> = {};
        manifests.forEach((m) => {
          catalog[m.domain] = {
            name: m.name,
            icon: `${config.BACKEND_URL}/v1/integration/${m.domain}/icon.png`,
          };
        });
        integrationCatalog = catalog;
      })
      .catch(() => undefined);

    await fetchIntegrationPickerPage(1);
  }

  function handleSubmitIntegrationPicker() {
    if (selectedIntegrationsToAttach.length === 0) return;
    isIntegrationPickerOpen = false;
  }

  async function handleConfirmAttachIntegration() {
    if (!configForAttach || selectedIntegrationsToAttach.length === 0) return;

    isAttaching = true;
    try {
      const results = await Promise.all(
        selectedIntegrationsToAttach.map((i) =>
          authenticatedFetch(
            `${config.BACKEND_URL}/v1/user-integration-embedding-config`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                userIntegrationId: i.id,
                embeddingConfigId: configForAttach!.id,
              }),
            },
          ),
        ),
      );

      const failedCount = results.filter((r) => !r.ok).length;
      const succeededCount = results.length - failedCount;

      if (succeededCount > 0) {
        toast.success('Embedding config attached', {
          description: `Reindexing started for ${succeededCount} integration${succeededCount === 1 ? '' : 's'} - this runs in the background.`,
        });
      }
      if (failedCount > 0) {
        toast.error('Some integrations failed to attach', {
          description: `${failedCount} of ${results.length} failed. Try again for those.`,
        });
      }

      selectedIntegrationsToAttach = [];
      configForAttach = null;
    } catch (error) {
      toast.error('Failed to attach embedding config', {
        description: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      isAttaching = false;
    }
  }

  function handleCancelAttachConfirm() {
    selectedIntegrationsToAttach = [];
    configForAttach = null;
  }

  // lifecycle

  onMount(() => {
    fetchConfigs();
    fetchUserSetting();
    organizations.load();
  });
</script>

<Toaster />

<div class="bg-background min-h-screen">
  <div class="text-foreground mx-auto max-w-4xl p-6">
    <!-- Header -->
    <header class="mb-8 flex items-start justify-between gap-4">
      <div>
        <h1 class="text-3xl font-bold tracking-tight md:text-4xl">
          Embedding Configs
        </h1>
        <p class="text-muted-foreground mt-2">
          Vector embedding providers used for semantic search. Attach one to an
          integration below, or from the integration's own page. Shared with
          everyone in your organization.
        </p>
      </div>
      <IconButton
        label="New Config"
        class="shrink-0"
        data-tutorial-anchor="create-embedding-config-button"
        onclick={openCreate}
      >
        <Plus class="h-4 w-4" />
      </IconButton>
    </header>

    <!-- Loading -->
    {#if isLoading}
      <div class="space-y-4">
        {#each Array(3) as _}
          <Skeleton class="h-24 w-full rounded-lg" />
        {/each}
      </div>

      <!-- Empty -->
    {:else if configs.length === 0}
      <div class="py-12 text-center">
        <p class="text-muted-foreground text-lg">No embedding configs yet</p>
        <p class="text-muted-foreground mt-2 text-sm">
          Create one to enable semantic search.
        </p>
      </div>

      <!-- List -->
    {:else}
      <div class="space-y-4">
        {#each configs as c (c.id)}
          <Card.Root>
            <Card.Header>
              <div class="flex items-center justify-between gap-2">
                {#if editingId === c.id}
                  <div class="flex flex-1 items-center gap-2">
                    <Input
                      bind:value={editingName}
                      placeholder={c.model || 'Name'}
                      class="h-8"
                      onkeydown={(e) => handleRenameKeydown(e, c.id)}
                      autofocus
                    />
                    <Button
                      size="icon"
                      variant="ghost"
                      class="h-8 w-8"
                      disabled={isSavingRename}
                      onclick={() => saveRename(c.id)}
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
                  </div>
                {:else}
                  <Card.Title class="flex items-center gap-2 text-lg">
                    {displayName(c)}
                    <Button
                      size="icon"
                      variant="ghost"
                      class="h-6 w-6"
                      onclick={() => startRename(c)}
                      aria-label="Rename"
                    >
                      <Pencil class="h-3.5 w-3.5" />
                    </Button>
                    {#if c.id === defaultConfigId}
                      <Tooltip.Provider>
                        <Tooltip.Root>
                          <Tooltip.Trigger>
                            {#snippet child({ props })}
                              <span
                                {...props}
                                class="inline-flex"
                                aria-label="Search default embedding config"
                              >
                                <Star
                                  class="h-4 w-4 fill-yellow-400 text-yellow-500"
                                />
                              </span>
                            {/snippet}
                          </Tooltip.Trigger>
                          <Tooltip.Content class="max-w-xs">
                            This is your search default. Searches use it unless
                            you pick a different one in advanced settings. It
                            doesn't affect which integrations get indexed.
                          </Tooltip.Content>
                        </Tooltip.Root>
                      </Tooltip.Provider>
                    {/if}
                  </Card.Title>
                  <IconButton
                    label="Delete"
                    variant="destructive"
                    onclick={() => (configToDelete = c)}
                  >
                    <Trash2 class="h-4 w-4" />
                  </IconButton>
                {/if}
              </div>
              <Card.Description>
                {c.provider} · {c.model || 'unknown model'}
              </Card.Description>
            </Card.Header>
            <Card.Content>
              <div
                class="text-muted-foreground grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4"
              >
                <div>
                  <span class="text-foreground font-medium">Dimension:</span>
                  {c.dimension ?? '-'}
                </div>
                <div>
                  <span class="text-foreground font-medium">Chunk size:</span>
                  {c.chunkSize ?? '-'}
                </div>
                <div>
                  <span class="text-foreground font-medium">Chunk overlap:</span
                  >
                  {c.chunkOverlap ?? '-'}
                </div>
                <div>
                  <span class="text-foreground font-medium">Created:</span>
                  {new Date(c.createdAt).toLocaleDateString()}
                </div>
                {#if organizations.nameOf(c.organizationId)}
                  <div
                    class="col-span-2 truncate"
                    data-testid="config-organization-name"
                  >
                    <span class="text-foreground font-medium"
                      >Organization:</span
                    >
                    {organizations.nameOf(c.organizationId)}
                  </div>
                {/if}
              </div>
              <div class="mt-4 flex items-center justify-between gap-4">
                <div>
                  <label
                    for={`always-apply-${c.id}`}
                    class="text-sm font-medium"
                  >
                    Always Apply
                  </label>
                  <p class="text-muted-foreground text-xs">
                    Attach to every integration anyone in your organization adds
                    from now on. Existing integrations aren't changed.
                  </p>
                </div>
                <Switch
                  id={`always-apply-${c.id}`}
                  checked={c.alwaysApply}
                  disabled={savingAlwaysApplyIds.includes(c.id)}
                  onCheckedChange={(v) => setAlwaysApply(c, v)}
                />
              </div>
              <div class="mt-4 flex flex-wrap gap-2">
                <IconButton
                  label="Attach Integrations"
                  onclick={() => handleOpenIntegrationPicker(c)}
                >
                  <Link2 class="h-4 w-4" />
                </IconButton>
                {#if c.id !== defaultConfigId}
                  <Button
                    variant="outline"
                    size="sm"
                    class="gap-2"
                    onclick={() => setAsDefault(c)}
                  >
                    <Star class="h-4 w-4" />
                    Set as Search Default
                  </Button>
                {/if}
              </div>
            </Card.Content>
          </Card.Root>
        {/each}
      </div>
    {/if}
  </div>
</div>

<!-- Create Dialog -->
<Dialog.Root bind:open={isCreateOpen}>
  <Dialog.Content class="sm:max-w-md" loading={isCreating}>
    <Dialog.Header>
      <Dialog.Title>New Embedding Config</Dialog.Title>
      <Dialog.Description>
        Creates the config and provisions its vector index. To embed an
        integration's content, attach the config to it afterwards, or turn on
        Always Apply to attach it to every integration anyone in your
        organization adds from now on.
      </Dialog.Description>
    </Dialog.Header>

    <div class="space-y-4">
      <OrganizationSelect
        organizations={organizations.list}
        bind:value={createOrganizationId}
      />

      <div class="space-y-1.5">
        <Label for="ec-name">Name (optional)</Label>
        <Input
          id="ec-name"
          bind:value={createName}
          placeholder="e.g. qwen3-embedding:8b (production)"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="ec-provider">Provider</Label>
        <Select
          type="single"
          value={createProvider}
          onValueChange={(v) => (createProvider = v)}
        >
          <SelectTrigger id="ec-provider" class="w-full">
            {createProvider}
          </SelectTrigger>
          <SelectContent>
            {#each PROVIDERS as p}
              <SelectItem value={p} label={p} />
            {/each}
          </SelectContent>
        </Select>
      </div>

      <div class="space-y-1.5">
        <Label for="ec-model">Model</Label>
        <Input
          id="ec-model"
          bind:value={createModel}
          placeholder="e.g. qwen3-embedding:8b"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="ec-base-url">Base URL (self-hosted providers)</Label>
        <Input
          id="ec-base-url"
          bind:value={createBaseUrl}
          placeholder="e.g. https://ollama.home.example.com"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="ec-api-key">API Key (hosted providers)</Label>
        <PasswordInput
          id="ec-api-key"
          bind:value={createApiKey}
          placeholder="sk-..."
        />
      </div>

      <div class="grid grid-cols-2 gap-4">
        <div class="space-y-1.5">
          <Label for="ec-chunk-size">Chunk Size</Label>
          <Input
            id="ec-chunk-size"
            type="number"
            bind:value={createChunkSize}
          />
        </div>
        <div class="space-y-1.5">
          <Label for="ec-chunk-overlap">Chunk Overlap</Label>
          <Input
            id="ec-chunk-overlap"
            type="number"
            bind:value={createChunkOverlap}
          />
        </div>
      </div>

      <div class="flex items-center justify-between gap-4">
        <div>
          <label for="ec-always-apply" class="text-sm font-medium">
            Always Apply
          </label>
          <p class="text-muted-foreground text-xs">
            Attach to every integration anyone in your organization adds from
            now on. Existing integrations aren't changed.
          </p>
        </div>
        <Switch id="ec-always-apply" bind:checked={createAlwaysApply} />
      </div>
    </div>

    <Dialog.Footer>
      <Button variant="outline" onclick={() => (isCreateOpen = false)}>
        Cancel
      </Button>
      <Button
        onclick={handleCreateSubmit}
        disabled={isCreating || organizations.hasFailed}
      >
        {isCreating ? 'Creating...' : 'Create'}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<!-- Delete Confirmation -->
<AlertDialog.Root open={configToDelete !== null}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Delete embedding config?</AlertDialog.Title>
      <AlertDialog.Description>
        Are you sure you want to delete "{configToDelete
          ? displayName(configToDelete)
          : ''}"? It's detached from every integration and its indexed vectors
        are deleted, so semantic search stops using it. This can't be undone.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel onclick={() => (configToDelete = null)}
        >Cancel</AlertDialog.Cancel
      >
      <AlertDialog.Action onclick={handleConfirmDelete} disabled={isDeleting}>
        {isDeleting ? 'Deleting...' : 'Delete'}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>

<!-- Attach Integrations: picker -->
<Dialog.Root bind:open={isIntegrationPickerOpen}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>Attach Integrations</Dialog.Title>
      <Dialog.Description>
        Choose the integrations to attach "{configForAttach
          ? displayName(configForAttach)
          : ''}" to.
      </Dialog.Description>
    </Dialog.Header>

    {#if isLoadingIntegrations}
      <div class="space-y-2">
        {#each Array(3) as _}
          <Skeleton class="h-14 w-full" />
        {/each}
      </div>
    {:else if availableIntegrations.length === 0}
      <p class="text-muted-foreground py-6 text-center text-sm">
        No integrations exist yet. Connect one first.
      </p>
    {:else}
      <div class="space-y-2">
        {#each availableIntegrations as i (i.id)}
          {@const info = integrationInfo(i)}
          <label
            class="hover:bg-muted flex w-full cursor-pointer items-center gap-3 rounded-md border p-3 text-left transition-colors"
          >
            <Checkbox
              checked={isIntegrationSelected(i.id)}
              onCheckedChange={() => toggleIntegrationSelected(i)}
              aria-label={`Select ${info.name}`}
            />
            <img
              src={info.icon}
              alt=""
              class="h-6 w-6 shrink-0 rounded"
              onerror={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            <span class="font-medium">{info.name}</span>
          </label>
        {/each}
      </div>

      {#if integrationPickerTotalPages > 1}
        <Pagination.Root
          count={integrationPickerTotalItems}
          page={integrationPickerPage}
          perPage={INTEGRATIONS_PER_PAGE}
          onPageChange={(page) => fetchIntegrationPickerPage(page)}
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

    <Dialog.Footer>
      <Button
        variant="outline"
        onclick={() => {
          isIntegrationPickerOpen = false;
          configForAttach = null;
          selectedIntegrationsToAttach = [];
        }}
      >
        Cancel
      </Button>
      <Button
        onclick={handleSubmitIntegrationPicker}
        disabled={selectedIntegrationsToAttach.length === 0}
      >
        Continue{selectedIntegrationsToAttach.length > 0
          ? ` (${selectedIntegrationsToAttach.length})`
          : ''}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<!-- Attach Integrations: reindex warning -->
<AlertDialog.Root
  open={!isIntegrationPickerOpen && selectedIntegrationsToAttach.length > 0}
>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>
        Attach embedding config to {selectedIntegrationsToAttach.length}
        integration{selectedIntegrationsToAttach.length === 1 ? '' : 's'}?
      </AlertDialog.Title>
      <AlertDialog.Description>
        {ATTACH_REINDEX_WARNING}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <ul
      class="text-muted-foreground max-h-40 space-y-1 overflow-y-auto text-sm"
    >
      {#each selectedIntegrationsToAttach as i (i.id)}
        <li>{integrationInfo(i).name}</li>
      {/each}
    </ul>
    <AlertDialog.Footer>
      <AlertDialog.Cancel onclick={handleCancelAttachConfirm}>
        Cancel
      </AlertDialog.Cancel>
      <AlertDialog.Action
        onclick={handleConfirmAttachIntegration}
        disabled={isAttaching}
      >
        {isAttaching ? 'Attaching...' : 'Attach'}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
