<script lang="ts">
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';
  import { Pencil, Check, X, Plus, Trash2 } from 'lucide-svelte';

  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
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

  // Types

  interface EmbeddingConfigResult {
    id: string;
    userId: string;
    provider: string;
    name: string | null;
    config: Record<string, any>;
    dimension: number | null;
    createdAt: string;
    updatedAt: string;
  }

  // Provider routing keys build-embeddings.ts actually supports - see
  // backend/src/v1/embedding-config/providers/build-embeddings.ts.
  const PROVIDERS = ['openai', 'ollama', 'voyage', 'google-genai', 'mistralai'];

  // State

  let configs = $state<EmbeddingConfigResult[]>([]);
  let isLoading = $state(false);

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

  // Delete confirmation state
  let configToDelete = $state<EmbeddingConfigResult | null>(null);
  let isDeleting = $state(false);

  // Helpers

  function displayName(c: EmbeddingConfigResult): string {
    return c.name || c.config?.model || c.provider;
  }

  function resetCreateForm() {
    createName = '';
    createProvider = 'ollama';
    createModel = '';
    createBaseUrl = '';
    createApiKey = '';
    createChunkSize = '1000';
    createChunkOverlap = '150';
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

    isCreating = true;
    try {
      const credentials: Record<string, any> = {};
      if (createApiKey.trim()) {
        credentials.apiKey = createApiKey.trim();
      }

      const embeddingConfig: Record<string, any> = {
        model: createModel.trim(),
      };
      if (createBaseUrl.trim()) {
        embeddingConfig.baseUrl = createBaseUrl.trim();
      }
      const chunkSize = parseInt(createChunkSize, 10);
      const chunkOverlap = parseInt(createChunkOverlap, 10);
      if (!isNaN(chunkSize)) embeddingConfig.chunkSize = chunkSize;
      if (!isNaN(chunkOverlap)) embeddingConfig.chunkOverlap = chunkOverlap;

      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/embedding-config`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider: createProvider,
            credentials,
            config: embeddingConfig,
            name: createName.trim() || undefined,
          }),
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

  // lifecycle

  onMount(() => {
    fetchConfigs();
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
          Vector embedding providers used for semantic search. Attaching one to
          an integration and reindexing is still done via the API.
        </p>
      </div>
      <Button onclick={() => (isCreateOpen = true)} class="shrink-0 gap-2">
        <Plus class="h-4 w-4" />
        New Config
      </Button>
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
                      placeholder={c.config?.model || 'Name'}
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
                  </Card.Title>
                  <Button
                    size="icon"
                    variant="ghost"
                    class="h-8 w-8"
                    onclick={() => (configToDelete = c)}
                    aria-label="Delete"
                  >
                    <Trash2 class="h-4 w-4" />
                  </Button>
                {/if}
              </div>
              <Card.Description>
                {c.provider} · {c.config?.model || 'unknown model'}
              </Card.Description>
            </Card.Header>
            <Card.Content>
              <div
                class="text-muted-foreground grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4"
              >
                <div>
                  <span class="text-foreground font-medium">Dimension:</span>
                  {c.dimension ?? '—'}
                </div>
                <div>
                  <span class="text-foreground font-medium">Chunk size:</span>
                  {c.config?.chunkSize ?? '—'}
                </div>
                <div>
                  <span class="text-foreground font-medium">Chunk overlap:</span
                  >
                  {c.config?.chunkOverlap ?? '—'}
                </div>
                <div>
                  <span class="text-foreground font-medium">Created:</span>
                  {new Date(c.createdAt).toLocaleDateString()}
                </div>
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
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>New Embedding Config</Dialog.Title>
      <Dialog.Description>
        Creates the config and provisions its vector index. Attaching it to an
        integration and reindexing existing content is a separate step, still
        done via the API for now.
      </Dialog.Description>
    </Dialog.Header>

    <div class="space-y-4">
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
        <Input
          id="ec-api-key"
          type="password"
          bind:value={createApiKey}
          placeholder="sk-..."
        />
      </div>

      <div class="grid grid-cols-2 gap-4">
        <div class="space-y-1.5">
          <Label for="ec-chunk-size">Chunk size</Label>
          <Input
            id="ec-chunk-size"
            type="number"
            bind:value={createChunkSize}
          />
        </div>
        <div class="space-y-1.5">
          <Label for="ec-chunk-overlap">Chunk overlap</Label>
          <Input
            id="ec-chunk-overlap"
            type="number"
            bind:value={createChunkOverlap}
          />
        </div>
      </div>
    </div>

    <Dialog.Footer>
      <Button variant="outline" onclick={() => (isCreateOpen = false)}>
        Cancel
      </Button>
      <Button onclick={handleCreateSubmit} disabled={isCreating}>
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
