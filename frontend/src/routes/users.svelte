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
  import { PasswordInput } from '$lib/components/ui/password-input';
  import { Label } from '$lib/components/ui/label';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import { Toaster } from '$lib/components/ui/sonner';
  import * as Dialog from '$lib/components/ui/dialog';
  import * as Pagination from '$lib/components/ui/pagination';
  import { Tabs, TabsList, TabsTrigger } from '$lib/components/ui/tabs';
  import InviteForm from '$lib/components/InviteForm.svelte';
  import OrganizationTeamSelect, {
    type Team,
  } from '$lib/components/OrganizationTeamSelect.svelte';
  import type { Organization } from '$lib/organizations.svelte';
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

  // What the signed-in person may do here: create accounts directly, invite
  // people with a link, or both
  let permissions = $state<string[] | null>(null);
  const canCreateUser = $derived(canAny(permissions, ['user.createOne']));
  const canInvite = $derived(canAny(permissions, ['invitation.createOne']));
  const canSeeInvitations = $derived(
    canAny(permissions, ['invitation.readMany']),
  );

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

  // Create dialog state
  let isCreateOpen = $state(false);
  // Which tab of the New User dialog: make the account, or invite them
  let createMode = $state<'user' | 'invitation'>('user');

  function openCreate() {
    createMode = canCreateUser ? 'user' : 'invitation';
    isCreateOpen = true;
  }
  let isCreating = $state(false);
  let createName = $state('');
  let createEmail = $state('');
  let createPassword = $state('');
  let createConfirmPassword = $state('');
  // Where the account goes, as with an invitation
  let createOrganization = $state<Organization | undefined>();
  let createTeam = $state<Team | undefined>();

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

    if (!createOrganization || !createTeam) {
      toast.error('Error', {
        description: 'Choose an organization and a team.',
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
            organizationId: createOrganization.id,
            teamId: createTeam.id,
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
          Everyone in your organizations. Create an account directly, or invite
          someone with a link they use to sign up.
        </p>
      </div>
      {#if canCreateUser || canInvite}
        <IconButton label="New User" class="shrink-0" onclick={openCreate}>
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

<!-- Create Dialog -->
<Dialog.Root bind:open={isCreateOpen}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>New User</Dialog.Title>
      <Dialog.Description>
        {createMode === 'user'
          ? 'Creates the account now, in the organization and team you pick. No email is sent: share the password with them yourself.'
          : 'Makes a link they open to choose a password and sign up. No email is sent: share the link yourself.'}
      </Dialog.Description>
    </Dialog.Header>

    {#if canCreateUser && canInvite}
      <Tabs
        value={createMode}
        onValueChange={(value) => (createMode = value as 'user' | 'invitation')}
      >
        <TabsList class="w-full">
          <TabsTrigger value="user" class="flex-1">Create User</TabsTrigger>
          <TabsTrigger value="invitation" class="flex-1">
            Create Invitation
          </TabsTrigger>
        </TabsList>
      </Tabs>
    {/if}

    {#if createMode === 'invitation'}
      <InviteForm
        onCancel={() => (isCreateOpen = false)}
        onCreated={() => (invitationsVersion += 1)}
      />
    {:else}
      <div class="space-y-4">
        <div class="space-y-1.5">
          <Label for="user-name">Name (optional)</Label>
          <Input
            id="user-name"
            bind:value={createName}
            placeholder="Jane Doe"
          />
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

        <OrganizationTeamSelect
          idPrefix="user"
          bind:organization={createOrganization}
          bind:team={createTeam}
        />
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
    {/if}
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
