<script lang="ts">
  // The list of organizations, or of one organization's teams: create,
  // rename, delete and open. The page and any open modal live in the URL.
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';
  import { Plus, Pencil, Trash2 } from 'lucide-svelte';

  import {
    followRouteQuery,
    getLiveRouteParam,
    updateRouteQuery,
  } from '$lib/url';
  import { apiRequest, type ApiMany } from '$lib/resource';
  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import { Label } from '$lib/components/ui/label';
  import * as Dialog from '$lib/components/ui/dialog';
  import * as AlertDialog from '$lib/components/ui/alert-dialog';
  import ListPagination from '$lib/components/ListPagination.svelte';
  import ListSkeleton from '$lib/components/ListSkeleton.svelte';
  import IconButton from '$lib/components/IconButton.svelte';

  interface NamedResult {
    id: string;
    name: string;
    isDefault: boolean;
    createdAt: string;
  }

  let {
    resource,
    title,
    description,
    heading = 'h2',
    organizationId,
    createDescription,
    deleteDescription,
  }: {
    resource: 'organization' | 'team';
    title: string;
    description: string;
    heading?: 'h1' | 'h2';
    organizationId?: string;
    createDescription: string;
    // Leave out to hide Delete (organizations can't be deleted for now)
    deleteDescription?: string;
  } = $props();

  const itemsPerPage = 10;
  const label = $derived(resource === 'team' ? 'Team' : 'Organization');

  let items = $state<NamedResult[]>([]);
  let total = $state(0);
  let page = $state(1);
  let isLoading = $state(true);

  let modal = $state<'create' | 'edit' | 'delete' | null>(null);
  let target = $state<NamedResult | null>(null);
  let name = $state('');
  let isSaving = $state(false);

  function showError(error: unknown) {
    console.error(error);
    toast.error('Error', {
      description: error instanceof Error ? error.message : String(error),
    });
  }

  async function fetchItems() {
    isLoading = true;
    try {
      const query = new URLSearchParams({
        skip: String((page - 1) * itemsPerPage),
        limit: String(itemsPerPage),
        ...(organizationId ? { organizationId } : {}),
      });
      const data = await apiRequest<ApiMany<NamedResult>>(
        `${resource}?${query}`,
      );

      // the last row on the last page was just deleted
      if (data.results.length === 0 && page > 1) {
        setPage(Math.max(1, Math.ceil(data.pagination.total / itemsPerPage)));
        return await fetchItems();
      }

      items = data.results;
      total = data.pagination.total;
    } catch (error) {
      showError(error);
    } finally {
      isLoading = false;
    }
  }

  function setPage(newPage: number) {
    page = newPage;
    updateRouteQuery({ page: newPage > 1 ? newPage : null });
  }

  function openModal(kind: typeof modal, item: NamedResult | null = null) {
    modal = kind;
    target = item;
    name = item?.name ?? '';
    updateRouteQuery({ modal: kind, modalId: item?.id });
  }

  function closeModal() {
    modal = null;
    updateRouteQuery({ modal: null, modalId: null });
  }

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();

    if (!name.trim()) {
      toast.error('Error', { description: 'Name is required.' });
      return;
    }

    const isCreate = modal === 'create';
    isSaving = true;
    try {
      if (isCreate) {
        await apiRequest(resource, 'POST', {
          name: name.trim(),
          ...(organizationId ? { organizationId } : {}),
        });
      } else {
        await apiRequest(`${resource}/${target?.id}`, 'PATCH', {
          name: name.trim(),
        });
      }

      toast.success('Success', {
        description: `${label} ${isCreate ? 'created' : 'updated'}.`,
      });
      closeModal();
      await fetchItems();
    } catch (error) {
      showError(error);
    } finally {
      isSaving = false;
    }
  }

  async function handleDelete() {
    isSaving = true;
    try {
      await apiRequest(`${resource}/${target?.id}`, 'DELETE');
      toast.success('Success', { description: `${label} deleted.` });
      closeModal();
      await fetchItems();
    } catch (error) {
      showError(error);
    } finally {
      isSaving = false;
    }
  }

  /**
   * Shows the page and modal the address asks for: on load, and on back,
   * forward or an edited address.
   */
  async function applyRouteState(isFirstLoad: boolean) {
    const pageNum = parseInt(getLiveRouteParam('page') ?? '', 10);
    const nextPage = pageNum > 0 ? pageNum : 1;
    if (isFirstLoad || nextPage !== page) {
      page = nextPage;
      await fetchItems();
    }

    const modalParam = getLiveRouteParam('modal');
    const modalId = getLiveRouteParam('modalId');

    if (modalParam === 'create') {
      if (modal !== 'create') {
        target = null;
        name = '';
        modal = 'create';
      }
    } else if (modalParam === 'edit' || modalParam === 'delete') {
      const item = items.find((i) => i.id === modalId);
      if (
        item &&
        !(modalParam === 'delete' && (item.isDefault || !deleteDescription))
      ) {
        if (modal !== modalParam || target?.id !== item.id) {
          target = item;
          name = item.name;
          modal = modalParam;
        }
      } else {
        closeModal();
      }
    } else {
      modal = null;
    }
  }

  onMount(() => applyRouteState(true));

  $effect(() => followRouteQuery(() => applyRouteState(false)));
</script>

<header class="mb-8 flex items-start justify-between gap-4">
  <div>
    <svelte:element
      this={heading}
      class={heading === 'h1'
        ? 'text-3xl font-bold tracking-tight md:text-4xl'
        : 'text-xl font-semibold'}
    >
      {title}
    </svelte:element>
    <p class="text-muted-foreground mt-2">{description}</p>
  </div>
  <IconButton
    label={`New ${label}`}
    class="shrink-0"
    onclick={() => openModal('create')}
  >
    <Plus class="h-4 w-4" />
  </IconButton>
</header>

{#if isLoading}
  <ListSkeleton />
{:else if items.length === 0}
  <div class="py-12 text-center">
    <p class="text-muted-foreground text-lg">
      No {title.toLowerCase()} yet
    </p>
  </div>
{:else}
  <ul class="space-y-0">
    {#each items as item (item.id)}
      <li class="border-border border-b">
        <div
          class="hover:bg-accent/50 flex items-center justify-between gap-4 px-2 py-4 transition-colors"
        >
          <a
            href={`/#/${resource}/${item.id}`}
            class="flex min-w-0 flex-1 flex-col gap-1"
          >
            <span
              class="text-foreground flex items-center gap-2 text-lg font-semibold"
            >
              <span class="truncate">{item.name}</span>
              {#if item.isDefault}
                <span
                  class="bg-muted text-muted-foreground inline-flex rounded-full px-2 py-0.5 text-xs font-medium"
                >
                  Default
                </span>
              {/if}
            </span>
            <span class="text-muted-foreground text-xs">
              Created {new Date(item.createdAt).toLocaleDateString()}
            </span>
          </a>

          <div class="flex shrink-0 items-center gap-2">
            <IconButton
              label={`Edit ${item.name}`}
              onclick={() => openModal('edit', item)}
            >
              <Pencil class="h-4 w-4" />
            </IconButton>
            {#if deleteDescription && !item.isDefault}
              <IconButton
                label={`Delete ${item.name}`}
                variant="destructive"
                onclick={() => openModal('delete', item)}
              >
                <Trash2 class="h-4 w-4" />
              </IconButton>
            {/if}
          </div>
        </div>
      </li>
    {/each}
  </ul>

  <ListPagination
    {page}
    {total}
    perPage={itemsPerPage}
    onPageChange={(newPage) => {
      setPage(newPage);
      fetchItems();
    }}
  />
{/if}

<!-- Create / Edit Dialog -->
<Dialog.Root
  open={modal === 'create' || modal === 'edit'}
  onOpenChange={(open) => {
    if (!open) closeModal();
  }}
>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>
        {modal === 'edit' ? 'Edit' : 'New'}
        {label}
      </Dialog.Title>
      <Dialog.Description>
        {modal === 'edit'
          ? 'Renaming changes nothing else.'
          : createDescription}
      </Dialog.Description>
    </Dialog.Header>

    <form onsubmit={handleSubmit} class="space-y-4">
      <div class="space-y-1.5">
        <Label for="named-list-name">Name</Label>
        <Input id="named-list-name" bind:value={name} maxlength={255} />
      </div>

      <Dialog.Footer>
        <Button type="button" variant="outline" onclick={closeModal}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSaving}>
          {#if modal === 'edit'}
            {isSaving ? 'Saving...' : 'Save'}
          {:else}
            {isSaving ? 'Creating...' : 'Create'}
          {/if}
        </Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>

<!-- Delete confirmation -->
<AlertDialog.Root
  open={modal === 'delete'}
  onOpenChange={(open) => {
    if (!open) closeModal();
  }}
>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Delete {target?.name}?</AlertDialog.Title>
      <AlertDialog.Description>{deleteDescription}</AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={isSaving}>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        onclick={handleDelete}
        disabled={isSaving}
        class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
      >
        {isSaving ? 'Deleting...' : 'Delete'}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
