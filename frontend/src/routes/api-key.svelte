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
  import { Plus, Pencil, Trash2, Copy, Check } from 'lucide-svelte';

  import { Button } from '$lib/components/ui/button';
  import IconButton from '$lib/components/IconButton.svelte';
  import { Input } from '$lib/components/ui/input';
  import { Label } from '$lib/components/ui/label';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import { Toaster } from '$lib/components/ui/sonner';
  import * as Dialog from '$lib/components/ui/dialog';
  import * as AlertDialog from '$lib/components/ui/alert-dialog';
  import * as Pagination from '$lib/components/ui/pagination';
  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';

  // Types

  interface ApiKeyResult {
    id: string;
    userId: string;
    name: string | null;
    maskedKey: string;
    createdAt: string;
    updatedAt: string;
  }

  // State

  let apiKeys = $state<ApiKeyResult[]>([]);
  let isLoading = $state(false);
  let currentPage = $state(1);
  let totalPages = $state(1);
  let totalItems = $state(0);
  const itemsPerPage = 10;

  // Create dialog state
  let isCreateOpen = $state(false);
  let isCreating = $state(false);
  let createName = $state('');

  // Reveal dialog state - the one and only time the full key is shown.
  let revealedKey = $state<string | null>(null);
  let hasCopied = $state(false);

  // Edit dialog state - only the name is mutable.
  let keyBeingEdited = $state<ApiKeyResult | null>(null);
  let editName = $state('');
  let isSavingEdit = $state(false);

  // Delete (revoke) state.
  let keyBeingDeleted = $state<ApiKeyResult | null>(null);
  let isDeleting = $state(false);

  // Data

  async function fetchApiKeys() {
    isLoading = true;
    try {
      const skip = (currentPage - 1) * itemsPerPage;
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/api-key?skip=${skip}&limit=${itemsPerPage}${await onlyMine()}`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );

      if (!response.ok) {
        throw new Error('Failed to fetch API keys');
      }

      const data = await response.json();
      apiKeys = data.results;
      totalItems = data.pagination.total;
      totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
    } catch (error) {
      console.error('Failed to fetch API keys:', error);
      toast.error('Error', {
        description: 'Failed to load API keys. Please try again.',
      });
    } finally {
      isLoading = false;
    }
  }

  function handlePageChange(newPage: number) {
    currentPage = newPage;
    updateRouteQuery({ page: newPage > 1 ? newPage : null });
    fetchApiKeys();
  }

  // Create handlers

  async function handleCreateSubmit() {
    isCreating = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/api-key`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: createName.trim() || undefined,
          }),
        },
      );

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.message || 'Failed to create API key');
      }

      const data = await response.json();

      isCreateOpen = false;
      createName = '';
      // Surface the full key exactly once - it can never be retrieved again.
      hasCopied = false;
      revealedKey = data.result.key;

      currentPage = 1;
      await fetchApiKeys();
    } catch (error) {
      console.error('Failed to create API key:', error);
      toast.error('Error', {
        description:
          error instanceof Error ? error.message : 'Failed to create API key.',
      });
    } finally {
      isCreating = false;
    }
  }

  async function copyRevealedKey() {
    if (!revealedKey) return;
    try {
      await navigator.clipboard.writeText(revealedKey);
      hasCopied = true;
      toast.success('Copied', { description: 'API key copied to clipboard.' });
    } catch {
      toast.error('Error', {
        description: 'Could not copy. Select the key and copy it manually.',
      });
    }
  }

  // Edit handlers

  function startEdit(apiKey: ApiKeyResult) {
    keyBeingEdited = apiKey;
    editName = apiKey.name ?? '';
  }

  async function handleEditSubmit() {
    if (!keyBeingEdited) return;

    isSavingEdit = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/api-key/${keyBeingEdited.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: editName.trim() || null }),
        },
      );

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.message || 'Failed to update API key');
      }

      const data = await response.json();
      apiKeys = apiKeys.map((k) => (k.id === data.result.id ? data.result : k));

      toast.success('Success', { description: 'API key updated.' });
      keyBeingEdited = null;
    } catch (error) {
      console.error('Failed to update API key:', error);
      toast.error('Error', {
        description:
          error instanceof Error ? error.message : 'Failed to update API key.',
      });
    } finally {
      isSavingEdit = false;
    }
  }

  // Delete (revoke) handlers

  async function handleDeleteConfirm() {
    if (!keyBeingDeleted) return;

    isDeleting = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/api-key/${keyBeingDeleted.id}`,
        { method: 'DELETE', headers: { 'Content-Type': 'application/json' } },
      );

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.message || 'Failed to revoke API key');
      }

      toast.success('Success', { description: 'API key revoked.' });
      keyBeingDeleted = null;
      await fetchApiKeys();
    } catch (error) {
      console.error('Failed to revoke API key:', error);
      toast.error('Error', {
        description:
          error instanceof Error ? error.message : 'Failed to revoke API key.',
      });
    } finally {
      isDeleting = false;
    }
  }

  // lifecycle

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
        fetchApiKeys();
      }
    }),
  );

  onMount(() => {
    applyRoutePage();
    fetchApiKeys();
  });
</script>

<Toaster />

<div class="bg-background min-h-screen">
  <div class="text-foreground mx-auto max-w-4xl p-6">
    <!-- Header -->
    <header class="mb-8 flex items-start justify-between gap-4">
      <div>
        <h1 class="text-3xl font-bold tracking-tight md:text-4xl">API Keys</h1>
        <p class="text-muted-foreground mt-2">
          Long-lived keys for programmatic access. Send one as
          <code class="bg-muted rounded px-1 py-0.5 text-xs"
            >Authorization: Bearer &lt;key&gt;</code
          >. A key acts as you, with full access - there are no scopes yet.
        </p>
      </div>
      <IconButton
        label="New API Key"
        class="shrink-0"
        onclick={() => (isCreateOpen = true)}
      >
        <Plus class="h-4 w-4" />
      </IconButton>
    </header>

    <!-- Loading -->
    {#if isLoading}
      <div class="space-y-4">
        {#each Array(3) as _}
          <div
            class="border-border flex items-center justify-between border-b py-4"
          >
            <div class="space-y-2">
              <Skeleton class="h-5 w-32" />
              <Skeleton class="h-4 w-48" />
            </div>
            <Skeleton class="h-9 w-20" />
          </div>
        {/each}
      </div>

      <!-- Empty -->
    {:else if apiKeys.length === 0}
      <div class="py-12 text-center">
        <p class="text-muted-foreground text-lg">No API keys yet</p>
      </div>

      <!-- List -->
    {:else}
      <ul class="space-y-0">
        {#each apiKeys as apiKey (apiKey.id)}
          <li class="border-border border-b">
            <div
              class="hover:bg-accent/50 flex items-center justify-between gap-4 px-2 py-4 transition-colors"
            >
              <div class="flex min-w-0 flex-col gap-1">
                <h2 class="text-foreground text-lg font-semibold">
                  {apiKey.name || '(unnamed)'}
                </h2>
                <p
                  class="text-muted-foreground font-mono text-sm tracking-wider"
                >
                  {apiKey.maskedKey}
                </p>
                <p class="text-muted-foreground text-xs">
                  Created {new Date(apiKey.createdAt).toLocaleDateString()}
                </p>
              </div>

              <div class="flex shrink-0 items-center gap-2">
                <IconButton label="Edit" onclick={() => startEdit(apiKey)}>
                  <Pencil class="h-4 w-4" />
                </IconButton>
                <IconButton
                  label="Revoke"
                  variant="destructive"
                  onclick={() => (keyBeingDeleted = apiKey)}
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
            perPage={itemsPerPage}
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

<!-- Create Dialog -->
<Dialog.Root bind:open={isCreateOpen}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>New API Key</Dialog.Title>
      <Dialog.Description>
        The full key is shown only once, right after you create it. Store it
        somewhere safe.
      </Dialog.Description>
    </Dialog.Header>

    <div class="space-y-4">
      <div class="space-y-1.5">
        <Label for="key-name">Name (optional)</Label>
        <Input
          id="key-name"
          bind:value={createName}
          placeholder="CI deploy key"
        />
      </div>
    </div>

    <Dialog.Footer>
      <Button
        variant="outline"
        onclick={() => {
          isCreateOpen = false;
          createName = '';
        }}
      >
        Cancel
      </Button>
      <Button onclick={handleCreateSubmit} disabled={isCreating}>
        {isCreating ? 'Creating...' : 'Create'}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<!-- Reveal Dialog - full key shown exactly once -->
<Dialog.Root
  open={revealedKey !== null}
  onOpenChange={(open) => {
    if (!open) revealedKey = null;
  }}
>
  <Dialog.Content class="sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>Copy your API key now</Dialog.Title>
      <Dialog.Description>
        This is the only time the full key is shown. Once you close this dialog
        it can never be retrieved again - only revoked.
      </Dialog.Description>
    </Dialog.Header>

    <div class="flex items-center gap-2">
      <code
        class="bg-muted text-foreground min-w-0 flex-1 overflow-x-auto rounded px-3 py-2 font-mono text-sm"
      >
        {revealedKey}
      </code>
      <Button
        variant="outline"
        size="icon"
        class="shrink-0"
        onclick={copyRevealedKey}
        aria-label={hasCopied ? 'Copied' : 'Copy to clipboard'}
      >
        {#if hasCopied}
          <Check class="h-4 w-4" />
        {:else}
          <Copy class="h-4 w-4" />
        {/if}
      </Button>
    </div>

    <Dialog.Footer>
      <Button onclick={() => (revealedKey = null)}>Done</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<!-- Edit Dialog -->
<Dialog.Root
  open={keyBeingEdited !== null}
  onOpenChange={(open) => {
    if (!open) keyBeingEdited = null;
  }}
>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>Edit API Key</Dialog.Title>
      <Dialog.Description>
        {keyBeingEdited?.maskedKey}
      </Dialog.Description>
    </Dialog.Header>

    <div class="space-y-4">
      <div class="space-y-1.5">
        <Label for="edit-key-name">Name</Label>
        <Input
          id="edit-key-name"
          bind:value={editName}
          placeholder="CI deploy key"
        />
      </div>
    </div>

    <Dialog.Footer>
      <Button variant="outline" onclick={() => (keyBeingEdited = null)}>
        Cancel
      </Button>
      <Button onclick={handleEditSubmit} disabled={isSavingEdit}>
        {isSavingEdit ? 'Saving...' : 'Save'}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<!-- Revoke confirmation -->
<AlertDialog.Root
  open={keyBeingDeleted !== null}
  onOpenChange={(open) => {
    if (!open) keyBeingDeleted = null;
  }}
>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Revoke this API key?</AlertDialog.Title>
      <AlertDialog.Description>
        {keyBeingDeleted?.name || '(unnamed)'} ({keyBeingDeleted?.maskedKey})
        will stop working immediately. Anything using it will lose access. This
        cannot be undone.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={isDeleting}>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        onclick={handleDeleteConfirm}
        disabled={isDeleting}
        class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
      >
        {isDeleting ? 'Revoking...' : 'Revoke'}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
