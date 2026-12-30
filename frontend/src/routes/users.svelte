<script lang="ts">
  import { onMount } from 'svelte';
  import {
    followRouteQuery,
    getLiveRouteParam,
    updateRouteQuery,
  } from '$lib/url';
  import { toast } from 'svelte-sonner';
  import { Plus, Pencil } from 'lucide-svelte';

  import { Button } from '$lib/components/ui/button';
  import IconButton from '$lib/components/IconButton.svelte';
  import { Input } from '$lib/components/ui/input';
  import { Label } from '$lib/components/ui/label';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import { Toaster } from '$lib/components/ui/sonner';
  import * as Dialog from '$lib/components/ui/dialog';
  import * as Pagination from '$lib/components/ui/pagination';
  import { Tabs, TabsList, TabsTrigger } from '$lib/components/ui/tabs';
  import InviteForm from '$lib/components/InviteForm.svelte';
  import PendingInvitations from '$lib/components/PendingInvitations.svelte';
  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';
  import { canAny, loadPermissions } from '$lib/stores/permissions';

  // Types

  interface UserResult {
    id: string;
    name: string;
    email: string;
    createdAt: string;
    updatedAt: string;
  }

  // State

  let users = $state<UserResult[]>([]);
  // The signed-in user's id: you can only edit your own account until an
  // admin role exists (Trello eS1nINEN).
  let currentUserId = $state<string | null>(null);
  let isLoading = $state(false);
  let currentPage = $state(1);
  let totalPages = $state(1);
  let totalItems = $state(0);
  const itemsPerPage = 10;

  // What the signed-in person may do here. People join only by accepting an
  // invitation: nobody's account is made, or added, for them.
  let permissions = $state<string[] | null>(null);
  const canInvite = $derived(canAny(permissions, ['invitation.create']));
  const canSeeInvitations = $derived(canAny(permissions, ['invitation.read']));

  // Users or Pending Invitations, kept in the URL (?tab=invitations)
  let tab = $state('users');
  // Bumped to reload the pending list after an invitation is made
  let invitationsVersion = $state(0);

  function handleTabChange(value: string) {
    tab = value;
    updateRouteQuery({
      tab: value === 'users' ? null : value,
      page: null,
    });
  }

  // Invite dialog state
  let isCreateOpen = $state(false);

  // Edit dialog state - API only supports updating `name` today (see
  // UserUpdateOneBodyDTO), so that's all this form offers.
  let userBeingEdited = $state<UserResult | null>(null);
  let editName = $state('');
  let isSavingEdit = $state(false);

  // Data

  async function fetchUsers() {
    isLoading = true;
    try {
      if (currentUserId === null) {
        const meResponse = await authenticatedFetch(
          `${config.BACKEND_URL}/v1/user/me`,
          { method: 'GET' },
        );
        if (meResponse.ok) {
          currentUserId = (await meResponse.json()).result?.id ?? null;
        }
      }
      const skip = (currentPage - 1) * itemsPerPage;
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user?skip=${skip}&limit=${itemsPerPage}`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );

      if (!response.ok) {
        throw new Error('Failed to fetch users');
      }

      const data = await response.json();
      users = data.results;
      totalItems = data.pagination.total;
      totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
    } catch (error) {
      console.error('Failed to fetch users:', error);
      toast.error('Error', {
        description: 'Failed to load users. Please try again.',
      });
    } finally {
      isLoading = false;
    }
  }

  function handlePageChange(newPage: number) {
    currentPage = newPage;
    updateRouteQuery({ page: newPage > 1 ? newPage : null });
    fetchUsers();
  }

  // Edit handlers

  function startEdit(user: UserResult) {
    userBeingEdited = user;
    editName = user.name;
  }

  async function handleEditSubmit() {
    if (!userBeingEdited) return;

    if (!editName.trim()) {
      toast.error('Error', { description: 'Name is required.' });
      return;
    }

    isSavingEdit = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user/${userBeingEdited.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: editName.trim() }),
        },
      );

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.message || 'Failed to update user');
      }

      const data = await response.json();
      users = users.map((u) => (u.id === data.result.id ? data.result : u));

      toast.success('Success', { description: 'User updated.' });
      userBeingEdited = null;
    } catch (error) {
      console.error('Failed to update user:', error);
      toast.error('Error', {
        description:
          error instanceof Error ? error.message : 'Failed to update user.',
      });
    } finally {
      isSavingEdit = false;
    }
  }

  // lifecycle

  onMount(() => {
    loadPermissions().then((loaded) => (permissions = loaded));
    applyRouteState();
    fetchUsers();
  });

  /** The tab and page the address asks for. Returns true if the page changed. */
  function applyRouteState(): boolean {
    tab = getLiveRouteParam('tab') === 'invitations' ? 'invitations' : 'users';
    const pageNum = parseInt(getLiveRouteParam('page') ?? '', 10);
    const page = !isNaN(pageNum) && pageNum > 0 ? pageNum : 1;
    if (page === currentPage) {
      return false;
    }
    currentPage = page;
    return true;
  }

  // Back, forward and an edited address show what the address asks for
  $effect(() =>
    followRouteQuery(() => {
      if (applyRouteState()) {
        fetchUsers();
      }
    }),
  );
</script>

<Toaster />

<div class="bg-background min-h-screen">
  <div class="text-foreground mx-auto max-w-4xl p-6">
    <!-- Header -->
    <header class="mb-8 flex items-start justify-between gap-4">
      <div>
        <h1 class="text-3xl font-bold tracking-tight md:text-4xl">Users</h1>
        <p class="text-muted-foreground mt-2">
          Everyone in this organization. To add someone, invite them: they join
          once they accept.
        </p>
      </div>
      {#if canInvite}
        <IconButton
          label="Invite Someone"
          class="shrink-0"
          onclick={() => (isCreateOpen = true)}
        >
          <Plus class="h-4 w-4" />
        </IconButton>
      {/if}
    </header>

    {#if canSeeInvitations}
      <Tabs value={tab} onValueChange={handleTabChange} class="mb-6">
        <TabsList>
          <TabsTrigger value="users">Users</TabsTrigger>
          <TabsTrigger value="invitations">Pending Invitations</TabsTrigger>
        </TabsList>
      </Tabs>
    {/if}

    {#if tab === 'invitations' && canSeeInvitations}
      {#key invitationsVersion}
        <PendingInvitations />
      {/key}

      <!-- Loading -->
    {:else if isLoading}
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
    {:else if users.length === 0}
      <div class="py-12 text-center">
        <p class="text-muted-foreground text-lg">No users yet</p>
      </div>

      <!-- List -->
    {:else}
      <ul class="space-y-0">
        {#each users as user (user.id)}
          <li class="border-border border-b">
            <div
              class="hover:bg-accent/50 flex items-center justify-between px-2 py-4 transition-colors"
            >
              <div class="flex flex-col gap-1">
                <h2 class="text-foreground text-lg font-semibold">
                  {user.name || '(no name)'}
                </h2>
                <p class="text-muted-foreground text-sm">{user.email}</p>
                <p class="text-muted-foreground text-xs">
                  Created {new Date(user.createdAt).toLocaleDateString()}
                </p>
              </div>

              {#if user.id === currentUserId}
                <IconButton label="Edit" onclick={() => startEdit(user)}>
                  <Pencil class="h-4 w-4" />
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

<!-- Invite Dialog -->
<Dialog.Root bind:open={isCreateOpen}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>Invite Someone</Dialog.Title>
      <Dialog.Description>
        Makes a link they open to accept, signing up first if they're new. No
        email is sent: share the link yourself.
      </Dialog.Description>
    </Dialog.Header>

    <InviteForm
      onCancel={() => (isCreateOpen = false)}
      onCreated={() => (invitationsVersion += 1)}
    />
  </Dialog.Content>
</Dialog.Root>

<!-- Edit Dialog -->
<Dialog.Root
  open={userBeingEdited !== null}
  onOpenChange={(open) => {
    if (!open) userBeingEdited = null;
  }}
>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>Edit User</Dialog.Title>
      <Dialog.Description>
        {userBeingEdited?.email}
      </Dialog.Description>
    </Dialog.Header>

    <div class="space-y-4">
      <div class="space-y-1.5">
        <Label for="edit-name">Name</Label>
        <Input id="edit-name" bind:value={editName} placeholder="Jane Doe" />
      </div>
    </div>

    <Dialog.Footer>
      <Button variant="outline" onclick={() => (userBeingEdited = null)}>
        Cancel
      </Button>
      <Button onclick={handleEditSubmit} disabled={isSavingEdit}>
        {isSavingEdit ? 'Saving...' : 'Save'}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
