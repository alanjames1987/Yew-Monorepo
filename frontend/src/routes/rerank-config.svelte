<script lang="ts">
  // List/create/edit/delete page for rerank configs - a user's configured
  // cross-encoder reranker (the final precision stage of search). Mirrors the
  // shape of ChatModelConfigPage but with the rerank provider set and a topN
  // knob instead of a prompt, and is self-contained like embedding-config
  // because its fields differ from the chat configs. Backend: /v1/rerank-config.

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

  interface RerankConfigResult {
    id: string;
    organizationId: string;
    createdByUserId: string;
    provider: string;
    name: string | null;
    model: string;
    baseUrl: string | null;
    topN: number | null;
    candidateLimit: number;
    createdAt: string;
    updatedAt: string;
  }

  // Provider routing keys build-reranker.ts supports - see
  // backend/src/common/llm/build-reranker.ts. infinity is the self-hosted
  // cross-encoder server; the rest are hosted rerank APIs.
  const PROVIDERS = ['infinity', 'cohere', 'jina', 'voyage'];

  const DEFAULT_PROVIDER = 'infinity';
  const DEFAULT_CANDIDATE_LIMIT = '200';

  // State

  let configs = $state<RerankConfigResult[]>([]);
  let isLoading = $state(false);

  // The user's default rerank config (from /v1/user-setting).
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
  let formTopN = $state('');
  let formCandidateLimit = $state(DEFAULT_CANDIDATE_LIMIT);
  // Create only: an existing config stays in its organization
  let formOrganizationId = $state('');

  // Delete confirmation state
  let configToDelete = $state<RerankConfigResult | null>(null);
  let isDeleting = $state(false);

  // Helpers

  function displayName(c: RerankConfigResult): string {
    return c.name || c.model || c.provider;
  }

  function openCreate() {
    editingId = null;
    formName = '';
    formProvider = DEFAULT_PROVIDER;
    formModel = '';
    formBaseUrl = '';
    formApiKey = '';
    formTopN = '';
    formCandidateLimit = DEFAULT_CANDIDATE_LIMIT;
    formOrganizationId = organizations.defaultId;
    isFormOpen = true;
  }

  function openEdit(c: RerankConfigResult) {
    editingId = c.id;
    formName = c.name || '';
    formProvider = c.provider;
    formModel = c.model || '';
    formBaseUrl = c.baseUrl || '';
    // The stored key is never sent to the browser - blank keeps it
    formApiKey = '';
    formTopN = c.topN != null ? String(c.topN) : '';
    formCandidateLimit = String(c.candidateLimit ?? 200);
    isFormOpen = true;
  }

  // Data

  async function fetchConfigs() {
    isLoading = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/rerank-config?limit=100`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );

      if (!response.ok) {
        throw new Error('Failed to fetch rerank configs');
      }

      const data = await response.json();
      configs = data.results;
    } catch (error) {
      console.error('Failed to fetch rerank configs:', error);
      toast.error('Error', {
        description: 'Failed to load rerank configs. Please try again.',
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
      defaultConfigId = data.result?.defaultRerankConfigId ?? null;
    } catch (error) {
      console.error('Failed to load user setting:', error);
    }
  }

  async function setAsDefault(c: RerankConfigResult) {
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-setting`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ defaultRerankConfigId: c.id }),
        },
      );
      if (!response.ok) {
        throw new Error('Failed to set default');
      }
      defaultConfigId = c.id;
      toast.success('Search default updated', {
        description: `"${displayName(c)}" is now your search default rerank config.`,
      });
    } catch (error) {
      console.error('Failed to set default rerank config:', error);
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

    // topN and candidateLimit are bound to <input type="number"> - don't trim
    // them (they're numbers, not strings; trimming is what threw "trim is not
    // a function"). parseInt and validate it's a real number in range; NaN
    // (empty/cleared field) means "unset".
    let topN: number | undefined;
    const topNParsed = parseInt(formTopN, 10);
    if (!Number.isNaN(topNParsed)) {
      if (topNParsed < 1 || topNParsed > 1000) {
        toast.error('Error', {
          description: 'Top N must be a whole number from 1 to 1000.',
        });
        return;
      }
      topN = topNParsed;
    }

    let candidateLimit: number | undefined;
    const candidateLimitParsed = parseInt(formCandidateLimit, 10);
    if (!Number.isNaN(candidateLimitParsed)) {
      if (candidateLimitParsed < 1 || candidateLimitParsed > 1000) {
        toast.error('Error', {
          description:
            'Candidate window must be a whole number from 1 to 1000.',
        });
        return;
      }
      candidateLimit = candidateLimitParsed;
    }

    if (
      topN !== undefined &&
      candidateLimit !== undefined &&
      candidateLimit < topN
    ) {
      toast.error('Error', {
        description: 'Candidate window must be greater than or equal to Top N.',
      });
      return;
    }

    const body: {
      provider: string;
      model: string;
      baseUrl?: string;
      apiKey?: string;
      // null clears it on update
      name?: string | null;
      topN?: number | null;
      candidateLimit?: number;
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
    if (candidateLimit !== undefined) {
      body.candidateLimit = candidateLimit;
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
      // null clears name/topN on update
      body.name = formName.trim() || null;
      body.topN = topN ?? null;
    } else {
      body.name = formName.trim() || undefined;
      body.topN = topN;
    }

    isSaving = true;
    try {
      const response = await authenticatedFetch(
        isEdit
          ? `${config.BACKEND_URL}/v1/rerank-config/${editingId}`
          : `${config.BACKEND_URL}/v1/rerank-config`,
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
        throw new Error(message || 'Failed to save rerank config');
      }

      toast.success('Success', {
        description: isEdit ? 'Rerank Config saved.' : 'Rerank Config created.',
      });

      isFormOpen = false;
      await fetchConfigs();
    } catch (error) {
      console.error('Failed to save rerank config:', error);
      toast.error('Error', {
        description:
          error instanceof Error
            ? error.message
            : 'Failed to save rerank config. Please try again.',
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
        `${config.BACKEND_URL}/v1/rerank-config/${configToDelete.id}`,
        { method: 'DELETE' },
      );

      if (!response.ok) {
        throw new Error('Failed to delete rerank config');
      }

      configs = configs.filter((c) => c.id !== configToDelete?.id);
      configToDelete = null;
    } catch (error) {
      console.error('Failed to delete rerank config:', error);
      toast.error('Error', {
        description: 'Failed to delete the rerank config. Please try again.',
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
          Rerank Configs
        </h1>
        <p class="text-muted-foreground mt-2">
          Cross-encoder rerankers that reorder search results by relevance.
          Shared with everyone in your organization.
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
        <p class="text-muted-foreground text-lg">No rerank configs yet</p>
        <p class="text-muted-foreground mt-2 text-sm">
          Create one to choose which reranker is used.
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
                              aria-label="Search default rerank config"
                            >
                              <Star
                                class="h-4 w-4 fill-yellow-400 text-yellow-500"
                              />
                            </span>
                          {/snippet}
                        </Tooltip.Trigger>
                        <Tooltip.Content class="max-w-xs">
                          This is your search default rerank config. Searches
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
                  <span class="text-foreground font-medium">Top N:</span>
                  {c.topN ?? '-'}
                </div>
                <div>
                  <span class="text-foreground font-medium">Window:</span>
                  {c.candidateLimit}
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
        {editingId ? 'Edit Rerank Config' : 'New Rerank Config'}
      </Dialog.Title>
      <Dialog.Description>
        Saving sends the provider one short test rerank request, so a wrong API
        key, model or base URL is caught here. Hosted providers charge a few
        tokens for it.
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
        <Label for="rc-name">Name (optional)</Label>
        <Input
          id="rc-name"
          bind:value={formName}
          placeholder="e.g. bge-reranker (homelab)"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="rc-provider">Provider</Label>
        <Select
          type="single"
          value={formProvider}
          onValueChange={(v) => (formProvider = v)}
        >
          <SelectTrigger id="rc-provider" class="w-full">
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
        <Label for="rc-model">Model</Label>
        <Input
          id="rc-model"
          bind:value={formModel}
          placeholder="e.g. BAAI/bge-reranker-v2-m3"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="rc-base-url">Base URL (optional)</Label>
        <Input
          id="rc-base-url"
          bind:value={formBaseUrl}
          placeholder="Required for infinity; blank uses the provider's default"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="rc-api-key">API Key</Label>
        <PasswordInput
          id="rc-api-key"
          bind:value={formApiKey}
          placeholder={editingId
            ? 'Leave blank to keep the saved key'
            : 'Not needed for a self-hosted Infinity'}
        />
      </div>

      <div class="space-y-1.5">
        <Label for="rc-top-n">Top N (optional)</Label>
        <Input
          id="rc-top-n"
          type="number"
          min="1"
          max="1000"
          bind:value={formTopN}
          placeholder="How many results to keep; blank lets search decide"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="rc-candidate-limit">Candidate Window</Label>
        <Input
          id="rc-candidate-limit"
          type="number"
          min="1"
          max="1000"
          bind:value={formCandidateLimit}
          placeholder="How many top search results to rerank (max 1000)"
        />
        <p class="text-muted-foreground text-xs">
          How many top search results are fed into the reranker before it
          reorders them. Higher is more thorough but slower.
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
      <AlertDialog.Title>Delete rerank config?</AlertDialog.Title>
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
