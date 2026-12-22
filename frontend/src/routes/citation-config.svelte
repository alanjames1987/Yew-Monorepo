<script lang="ts">
  // List/create/edit/delete page for citation configs - a user's configured
  // cross-encoder that decides which sources get cited in a summary. Mirrors
  // the shape of the rerank-config page but with a single minConfidence knob
  // (the support-score cutoff) instead of topN/candidateLimit, and is
  // self-contained like embedding-config because its fields differ from the
  // chat configs. Backend: /v1/citation-config.

  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';
  import { Pencil, Plus, Trash2, Star } from 'lucide-svelte';
  import * as Tooltip from '$lib/components/ui/tooltip';

  import { Button } from '$lib/components/ui/button';
  import IconButton from '$lib/components/IconButton.svelte';
  import { Input } from '$lib/components/ui/input';
  import { PasswordInput } from '$lib/components/ui/password-input';
  import { Label } from '$lib/components/ui/label';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import { Toaster } from '$lib/components/ui/sonner';
  import * as Card from '$lib/components/ui/card';
  import * as Dialog from '$lib/components/ui/dialog';
  import * as AlertDialog from '$lib/components/ui/alert-dialog';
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

  interface CitationConfigResult {
    id: string;
    organizationId: string;
    createdByUserId: string;
    provider: string;
    name: string | null;
    model: string;
    baseUrl: string | null;
    minConfidence: number | null;
    createdAt: string;
    updatedAt: string;
  }

  // Provider routing keys build-reranker.ts supports - see
  // backend/src/common/llm/build-reranker.ts. infinity is the self-hosted
  // cross-encoder server; the rest are hosted rerank APIs.
  const PROVIDERS = ['infinity', 'cohere', 'jina', 'voyage'];

  const DEFAULT_PROVIDER = 'infinity';

  // State

  let configs = $state<CitationConfigResult[]>([]);
  let isLoading = $state(false);

  // The user's default citation config (from /v1/user-setting).
  let defaultConfigId = $state<string | null>(null);

  const organizations = new UserOrganizations();

  // Form dialog state - shared by create and edit. editingId is null
  // when creating.
  let isFormOpen = $state(false);
  let isSaving = $state(false);
  let editingId = $state<string | null>(null);
  let formName = $state('');
  let formProvider = $state(DEFAULT_PROVIDER);
  let formModel = $state('');
  let formBaseUrl = $state('');
  let formApiKey = $state('');
  let formMinConfidence = $state('');
  // Create only: an existing config stays in its organization
  let formOrganizationId = $state('');

  // Delete confirmation state
  let configToDelete = $state<CitationConfigResult | null>(null);
  let isDeleting = $state(false);

  // Helpers

  function displayName(c: CitationConfigResult): string {
    return c.name || c.model || c.provider;
  }

  function openCreate() {
    editingId = null;
    formName = '';
    formProvider = DEFAULT_PROVIDER;
    formModel = '';
    formBaseUrl = '';
    formApiKey = '';
    formMinConfidence = '';
    formOrganizationId = organizations.defaultId;
    isFormOpen = true;
  }

  function openEdit(c: CitationConfigResult) {
    editingId = c.id;
    formName = c.name || '';
    formProvider = c.provider;
    formModel = c.model || '';
    formBaseUrl = c.baseUrl || '';
    // The stored key is never sent to the browser - blank keeps it
    formApiKey = '';
    formMinConfidence = c.minConfidence != null ? String(c.minConfidence) : '';
    isFormOpen = true;
  }

  // Data

  async function fetchConfigs() {
    isLoading = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/citation-config?limit=100`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );

      if (!response.ok) {
        throw new Error('Failed to fetch citation configs');
      }

      const data = await response.json();
      configs = data.results;
    } catch (error) {
      console.error('Failed to fetch citation configs:', error);
      toast.error('Error', {
        description: 'Failed to load citation configs. Please try again.',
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
      defaultConfigId = data.result?.defaultCitationConfigId ?? null;
    } catch (error) {
      console.error('Failed to load user setting:', error);
    }
  }

  async function setAsDefault(c: CitationConfigResult) {
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-setting`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ defaultCitationConfigId: c.id }),
        },
      );
      if (!response.ok) {
        throw new Error('Failed to set default');
      }
      defaultConfigId = c.id;
      toast.success('Search default updated', {
        description: `"${displayName(c)}" is now your search default citation config.`,
      });
    } catch (error) {
      console.error('Failed to set default citation config:', error);
      toast.error('Error', {
        description: 'Failed to set the default. Please try again.',
      });
    }
  }

  // Form handlers

  async function handleFormSubmit() {
    if (!formModel.trim()) {
      toast.error('Error', { description: 'Model is required.' });
      return;
    }

    // minConfidence is bound to <input type="number"> - don't trim it (it's a
    // number, not a string; trimming is what threw "trim is not a function").
    // parseFloat and validate it's a real number in [0, 1]; NaN (empty/cleared
    // field) means "unset" and lets the backend default it.
    let minConfidence: number | undefined;
    const minConfidenceParsed = parseFloat(formMinConfidence);
    if (!Number.isNaN(minConfidenceParsed)) {
      if (minConfidenceParsed < 0 || minConfidenceParsed > 1) {
        toast.error('Error', {
          description: 'Minimum confidence must be a number from 0 to 1.',
        });
        return;
      }
      minConfidence = minConfidenceParsed;
    }

    const body: {
      provider: string;
      model: string;
      baseUrl?: string;
      apiKey?: string;
      // null clears it on update
      name?: string | null;
      minConfidence?: number | null;
      organizationId?: string;
    } = {
      provider: formProvider,
      model: formModel.trim(),
    };
    if (formBaseUrl.trim()) {
      body.baseUrl = formBaseUrl.trim();
    }
    if (formApiKey.trim()) {
      body.apiKey = formApiKey.trim();
    }

    const isEdit = editingId !== null;
    if (!isEdit) {
      const organizationId = organizations.forCreate(formOrganizationId);
      if (!organizationId) {
        toast.error('Error', {
          description: organizations.cannotCreateReason,
        });
        return;
      }
      body.organizationId = organizationId;
    }
    if (isEdit) {
      // null clears name/minConfidence on update
      body.name = formName.trim() || null;
      body.minConfidence = minConfidence ?? null;
    } else {
      body.name = formName.trim() || undefined;
      body.minConfidence = minConfidence;
    }

    isSaving = true;
    try {
      const response = await authenticatedFetch(
        isEdit
          ? `${config.BACKEND_URL}/v1/citation-config/${editingId}`
          : `${config.BACKEND_URL}/v1/citation-config`,
        {
          method: isEdit ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
      );

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        const message = Array.isArray(data?.message)
          ? data.message.join(', ')
          : data?.message;
        throw new Error(message || 'Failed to save citation config');
      }

      toast.success('Success', {
        description: isEdit
          ? 'Citation Config saved.'
          : 'Citation Config created.',
      });

      isFormOpen = false;
      await fetchConfigs();
    } catch (error) {
      console.error('Failed to save citation config:', error);
      toast.error('Error', {
        description:
          error instanceof Error
            ? error.message
            : 'Failed to save citation config. Please try again.',
      });
    } finally {
      isSaving = false;
    }
  }

  // Delete handlers

  async function handleConfirmDelete() {
    if (!configToDelete) return;

    isDeleting = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/citation-config/${configToDelete.id}`,
        { method: 'DELETE' },
      );

      if (!response.ok) {
        throw new Error('Failed to delete citation config');
      }

      configs = configs.filter((c) => c.id !== configToDelete?.id);
      configToDelete = null;
    } catch (error) {
      console.error('Failed to delete citation config:', error);
      toast.error('Error', {
        description: 'Failed to delete the citation config. Please try again.',
      });
    } finally {
      isDeleting = false;
    }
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
          Citation Configs
        </h1>
        <p class="text-muted-foreground mt-2">
          Cross-encoders that decide which sources are cited in a summary by
          scoring how well each supports it. Shared with everyone in your
          organization.
        </p>
      </div>
      <IconButton label="New Config" class="shrink-0" onclick={openCreate}>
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
        <p class="text-muted-foreground text-lg">No citation configs yet</p>
        <p class="text-muted-foreground mt-2 text-sm">
          Create one to choose which cross-encoder cites sources.
        </p>
      </div>

      <!-- List -->
    {:else}
      <div class="space-y-4">
        {#each configs as c (c.id)}
          <Card.Root>
            <Card.Header>
              <div class="flex items-center justify-between gap-2">
                <Card.Title class="flex items-center gap-2 text-lg">
                  {displayName(c)}
                  {#if c.id === defaultConfigId}
                    <Tooltip.Provider>
                      <Tooltip.Root>
                        <Tooltip.Trigger>
                          {#snippet child({ props })}
                            <span
                              {...props}
                              class="inline-flex"
                              aria-label="Search default citation config"
                            >
                              <Star
                                class="h-4 w-4 fill-yellow-400 text-yellow-500"
                              />
                            </span>
                          {/snippet}
                        </Tooltip.Trigger>
                        <Tooltip.Content class="max-w-xs">
                          This is your search default citation config. Searches
                          use it unless you pick a different one in advanced
                          settings.
                        </Tooltip.Content>
                      </Tooltip.Root>
                    </Tooltip.Provider>
                  {/if}
                </Card.Title>
                <div class="flex items-center gap-1">
                  <IconButton label="Edit" onclick={() => openEdit(c)}>
                    <Pencil class="h-4 w-4" />
                  </IconButton>
                  <IconButton
                    label="Delete"
                    variant="destructive"
                    onclick={() => (configToDelete = c)}
                  >
                    <Trash2 class="h-4 w-4" />
                  </IconButton>
                </div>
              </div>
              <Card.Description>
                {c.provider} · {c.model || 'unknown model'}
              </Card.Description>
            </Card.Header>
            <Card.Content class="space-y-3">
              <div
                class="text-muted-foreground grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3"
              >
                <div class="truncate">
                  <span class="text-foreground font-medium">Base URL:</span>
                  {c.baseUrl || 'Provider default'}
                </div>
                <div>
                  <span class="text-foreground font-medium"
                    >Min confidence:</span
                  >
                  {c.minConfidence ?? '-'}
                </div>
                <div>
                  <span class="text-foreground font-medium">Created:</span>
                  {new Date(c.createdAt).toLocaleDateString()}
                </div>
                {#if organizations.nameOf(c.organizationId)}
                  <div class="truncate" data-testid="config-organization-name">
                    <span class="text-foreground font-medium"
                      >Organization:</span
                    >
                    {organizations.nameOf(c.organizationId)}
                  </div>
                {/if}
              </div>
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
            </Card.Content>
          </Card.Root>
        {/each}
      </div>
    {/if}
  </div>
</div>

<!-- Create / Edit Dialog -->
<Dialog.Root bind:open={isFormOpen}>
  <Dialog.Content
    class="max-h-[90vh] overflow-y-auto sm:max-w-lg"
    loading={isSaving}
  >
    <Dialog.Header>
      <Dialog.Title>
        {editingId ? 'Edit Citation Config' : 'New Citation Config'}
      </Dialog.Title>
      <Dialog.Description>
        Saving sends the provider one short test request, so a wrong API key,
        model or base URL is caught here. Hosted providers charge a few tokens
        for it.
      </Dialog.Description>
    </Dialog.Header>

    <div class="space-y-4">
      {#if !editingId}
        <OrganizationSelect
          organizations={organizations.list}
          bind:value={formOrganizationId}
        />
      {/if}

      <div class="space-y-1.5">
        <Label for="cc-name">Name (optional)</Label>
        <Input
          id="cc-name"
          bind:value={formName}
          placeholder="e.g. bge-reranker (homelab)"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="cc-provider">Provider</Label>
        <Select
          type="single"
          value={formProvider}
          onValueChange={(v) => (formProvider = v)}
        >
          <SelectTrigger id="cc-provider" class="w-full">
            {formProvider}
          </SelectTrigger>
          <SelectContent>
            {#each PROVIDERS as p}
              <SelectItem value={p} label={p} />
            {/each}
          </SelectContent>
        </Select>
      </div>

      <div class="space-y-1.5">
        <Label for="cc-model">Model</Label>
        <Input
          id="cc-model"
          bind:value={formModel}
          placeholder="e.g. BAAI/bge-reranker-v2-m3"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="cc-base-url">Base URL (optional)</Label>
        <Input
          id="cc-base-url"
          bind:value={formBaseUrl}
          placeholder="Required for infinity; blank uses the provider's default"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="cc-api-key">API Key</Label>
        <PasswordInput
          id="cc-api-key"
          bind:value={formApiKey}
          placeholder={editingId
            ? 'Leave blank to keep the saved key'
            : 'Not needed for a self-hosted Infinity'}
        />
      </div>

      <div class="space-y-1.5">
        <Label for="cc-min-confidence">Minimum Confidence (optional)</Label>
        <Input
          id="cc-min-confidence"
          type="number"
          min="0"
          max="1"
          step="0.05"
          bind:value={formMinConfidence}
          placeholder="Support-score cutoff from 0 to 1; blank uses the default"
        />
        <p class="text-muted-foreground text-xs">
          Sources scoring below this (0-1) are dropped from the citations.
          Default 0.5.
        </p>
      </div>
    </div>

    <Dialog.Footer>
      <Button variant="outline" onclick={() => (isFormOpen = false)}>
        Cancel
      </Button>
      <Button
        onclick={handleFormSubmit}
        disabled={isSaving || (!editingId && organizations.hasFailed)}
      >
        {#if isSaving}
          Checking and saving...
        {:else}
          {editingId ? 'Save' : 'Create'}
        {/if}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<!-- Delete Confirmation -->
<AlertDialog.Root open={configToDelete !== null}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Delete citation config?</AlertDialog.Title>
      <AlertDialog.Description>
        Are you sure you want to delete "{configToDelete
          ? displayName(configToDelete)
          : ''}"? Its saved API key is deleted with it. This can't be undone.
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
