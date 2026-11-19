<script lang="ts">
  import { onMount } from 'svelte';
  import { getRouteParam, updateRouteQuery } from '$lib/url';
  import { toast } from 'svelte-sonner';
  import { Plus, Pencil } from 'lucide-svelte';

  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import { PasswordInput } from '$lib/components/ui/password-input';
  import { Label } from '$lib/components/ui/label';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import { Toaster } from '$lib/components/ui/sonner';
  import * as Dialog from '$lib/components/ui/dialog';
  import * as Pagination from '$lib/components/ui/pagination';
  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';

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

  // Create dialog state
  let isCreateOpen = $state(false);
  let isCreating = $state(false);
  let createName = $state('');
  let createEmail = $state('');
  let createPassword = $state('');
  let createConfirmPassword = $state('');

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

  // Create handlers

  function resetCreateForm() {
    createName = '';
    createEmail = '';
    createPassword = '';
    createConfirmPassword = '';
  }

  async function handleCreateSubmit() {
    if (!createEmail.trim() || !createPassword.trim()) {
      toast.error('Error', {
        description: 'Email and password are required.',
      });
      return;
    }

    if (createPassword.length < 8) {
      toast.error('Error', {
        description: 'Password must be at least 8 characters.',
      });
      return;
    }

    if (createPassword !== createConfirmPassword) {
      toast.error('Error', {
        description: 'Passwords do not match.',
      });
      return;
    }

    isCreating = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: createName.trim() || undefined,
            email: createEmail.trim(),
            password: createPassword,
          }),
        },
      );

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.message || 'Failed to create user');
      }

      toast.success('Success', { description: 'User created.' });

      isCreateOpen = false;
      resetCreateForm();
      currentPage = 1;
      await fetchUsers();
    } catch (error) {
      console.error('Failed to create user:', error);
      toast.error('Error', {
        description:
          error instanceof Error ? error.message : 'Failed to create user.',
      });
    } finally {
      isCreating = false;
    }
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
    const page = getRouteParam('page');
    if (page) {
      const pageNum = parseInt(page, 10);
      if (!isNaN(pageNum) && pageNum > 0) {
        currentPage = pageNum;
      }
    }
    fetchUsers();
  });
</script>

<Toaster />

<div class="bg-background min-h-screen">
  <div class="text-foreground mx-auto max-w-4xl p-6">
    <!-- Header -->
    <header class="mb-8 flex items-start justify-between gap-4">
      <div>
        <h1 class="text-3xl font-bold tracking-tight md:text-4xl">Users</h1>
        <p class="text-muted-foreground mt-2">
          Every account on this instance. No roles yet - any signed-in user can
          add accounts, and you can only edit or delete your own.
        </p>
      </div>
      <Button onclick={() => (isCreateOpen = true)} class="shrink-0 gap-2">
        <Plus class="h-4 w-4" />
        New User
      </Button>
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
                <Button
                  variant="outline"
                  size="sm"
                  class="gap-2"
                  onclick={() => startEdit(user)}
                >
                  <Pencil class="h-4 w-4" />
                  Edit
                </Button>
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

<!-- Create Dialog -->
<Dialog.Root bind:open={isCreateOpen}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>New User</Dialog.Title>
      <Dialog.Description>
        Creates a new account. No invite email is sent - share the password with
        them directly.
      </Dialog.Description>
    </Dialog.Header>

    <div class="space-y-4">
      <div class="space-y-1.5">
        <Label for="user-name">Name (optional)</Label>
        <Input id="user-name" bind:value={createName} placeholder="Jane Doe" />
      </div>

      <div class="space-y-1.5">
        <Label for="user-email">Email</Label>
        <Input
          id="user-email"
          type="email"
          bind:value={createEmail}
          placeholder="jane@example.com"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="user-password">Password</Label>
        <PasswordInput
          id="user-password"
          bind:value={createPassword}
          placeholder="At least 8 characters"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="user-confirm-password">Confirm Password</Label>
        <PasswordInput
          id="user-confirm-password"
          bind:value={createConfirmPassword}
          placeholder="Re-enter password"
        />
      </div>
    </div>

    <Dialog.Footer>
      <Button
        variant="outline"
        onclick={() => {
          isCreateOpen = false;
          resetCreateForm();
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
