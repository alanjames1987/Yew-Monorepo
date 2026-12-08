<script lang="ts">
  // The people in an organization or on a team: list, add and remove. The
  // page and any open modal live in the URL.
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';
  import { Plus, Shield, UserMinus } from 'lucide-svelte';

  import { getRouteParam, updateRouteQuery } from '$lib/url';
  import { apiRequest, readAll } from '$lib/resource';
  import { Button } from '$lib/components/ui/button';
  import { Label } from '$lib/components/ui/label';
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
  } from '$lib/components/ui/select';
  import * as Dialog from '$lib/components/ui/dialog';
  import * as AlertDialog from '$lib/components/ui/alert-dialog';
  import ListPagination from '$lib/components/ListPagination.svelte';
  import IconButton from '$lib/components/IconButton.svelte';
  import ListSkeleton from '$lib/components/ListSkeleton.svelte';
  import PermissionDialog from '$lib/components/PermissionDialog.svelte';

  interface Membership {
    id: string;
    userId: string;
    createdAt: string;
  }

  interface UserResult {
    id: string;
    name: string;
    email: string;
  }

  let { organizationId, teamId }: { organizationId: string; teamId?: string } =
    $props();

  const itemsPerPage = 10;
  const resource = $derived(teamId ? 'team-user' : 'organization-user');
  const owner = $derived<Record<string, string>>(
    teamId ? { teamId } : { organizationId },
  );
  const place = $derived(teamId ? 'team' : 'organization');

  let members = $state<Membership[]>([]);
  // Memberships only hold user ids, so the people are read separately.
  let users = $state<Record<string, UserResult>>({});
  let total = $state(0);
  let page = $state(1);
  let isLoading = $state(true);

  // Permissions: only loaded if the viewer may manage them (Trello 8rgMr2wW)
  interface GrantResult {
    userId: string;
    permission: string;
  }
  let canManage = $state(false);
  let grants = $state<GrantResult[]>([]);
  let available = $state<string[]>([]);
  let ownerUserId = $state<string | null>(null);
  let placeName = $state('');
  let allNames = $state<Record<string, string>>({});
  let permissionsFor = $state<Membership | null>(null);

  function permissionsOf(userId: string): string[] {
    return grants
      .filter((grant) => grant.userId === userId)
      .map((grant) => grant.permission);
  }

  async function fetchGrants() {
    try {
      const data = await apiRequest(`grant?${new URLSearchParams(owner)}`);
      grants = data.results;
      available = data.available;
      canManage = true;
    } catch {
      // No grant.readMany here: the column and button stay hidden
      canManage = false;
    }
  }

  async function fetchPlace() {
    try {
      const organization = await apiRequest(`organization/${organizationId}`);
      ownerUserId = organization.result.ownerUserId;
      placeName = organization.result.name;
      if (teamId) {
        const team = await apiRequest(`team/${teamId}`);
        placeName = `the ${team.result.name} team`;
      }
    } catch (error) {
      console.error(error);
    }
  }

  async function openPermissions(member: Membership) {
    permissionsFor = member;
    updateRouteQuery({ modal: 'permissions', modalId: member.id });
    if (Object.keys(allNames).length === 0) {
      try {
        const everyone = await readAll<UserResult>('user');
        allNames = Object.fromEntries(
          everyone.map((user) => [user.id, nameOf(user)]),
        );
      } catch (error) {
        console.error(error);
      }
    }
  }

  function closePermissions() {
    permissionsFor = null;
    updateRouteQuery({ modal: null, modalId: null });
  }

  function summary(userId: string): string {
    if (!teamId && userId === ownerUserId) return 'Owner: everything';
    const held = permissionsOf(userId);
    if (held.includes('*')) return 'Everything (*)';
    if (held.length === 0) return 'No permissions';
    return held.length === 1 ? '1 permission' : `${held.length} permissions`;
  }

  let modal = $state<'add' | 'remove' | null>(null);
  let target = $state<Membership | null>(null);
  let candidates = $state<UserResult[]>([]);
  let isLoadingCandidates = $state(false);
  let selectedUserId = $state('');
  let isSaving = $state(false);

  function showError(error: unknown) {
    console.error(error);
    toast.error('Error', {
      description: error instanceof Error ? error.message : String(error),
    });
  }

  function nameOf(user: UserResult | undefined): string {
    return user?.name || user?.email || '(unknown)';
  }

  async function fetchMembers() {
    isLoading = true;
    try {
      const query = new URLSearchParams({
        ...owner,
        skip: String((page - 1) * itemsPerPage),
        limit: String(itemsPerPage),
      });
      const data = await apiRequest(`${resource}?${query}`);

      // the last person on the last page was just removed
      if (data.results.length === 0 && page > 1) {
        setPage(Math.max(1, Math.ceil(data.pagination.total / itemsPerPage)));
        return await fetchMembers();
      }

      if (data.results.length > 0) {
        const userQuery = new URLSearchParams({ limit: String(itemsPerPage) });
        for (const member of data.results) {
          userQuery.append('inIds[]', member.userId);
        }
        const userData = await apiRequest(`user?${userQuery}`);
        users = Object.fromEntries(
          userData.results.map((user: UserResult) => [user.id, user]),
        );
      }

      members = data.results;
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

  // Who can be added: for an organization, every account that isn't in it.
  // For a team, everyone in its organization who isn't on it.
  async function fetchCandidates() {
    isLoadingCandidates = true;
    try {
      const [allUsers, current, inOrganization] = await Promise.all([
        readAll<UserResult>('user'),
        readAll<Membership>(resource, owner),
        teamId
          ? readAll<Membership>('organization-user', { organizationId })
          : null,
      ]);
      const taken = new Set(current.map((m) => m.userId));
      const allowed = inOrganization
        ? new Set(inOrganization.map((m) => m.userId))
        : null;

      candidates = allUsers
        .filter((u) => !taken.has(u.id) && (!allowed || allowed.has(u.id)))
        .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
    } catch (error) {
      showError(error);
    } finally {
      isLoadingCandidates = false;
    }
  }

  function openAdd() {
    modal = 'add';
    selectedUserId = '';
    updateRouteQuery({ modal: 'add', modalId: null });
    fetchCandidates();
  }

  function openRemove(member: Membership) {
    modal = 'remove';
    target = member;
    updateRouteQuery({ modal: 'remove', modalId: member.id });
  }

  function closeModal() {
    modal = null;
    updateRouteQuery({ modal: null, modalId: null });
  }

  async function handleAdd() {
    isSaving = true;
    try {
      await apiRequest(resource, 'POST', { ...owner, userId: selectedUserId });
      toast.success('Success', { description: `Added to the ${place}.` });
      closeModal();
      await fetchMembers();
    } catch (error) {
      showError(error);
    } finally {
      isSaving = false;
    }
  }

  async function handleRemove() {
    isSaving = true;
    try {
      await apiRequest(`${resource}/${target?.id}`, 'DELETE');
      toast.success('Success', { description: `Removed from the ${place}.` });
      closeModal();
      await fetchMembers();
    } catch (error) {
      showError(error);
    } finally {
      isSaving = false;
    }
  }

  onMount(async () => {
    const pageNum = parseInt(getRouteParam('page') ?? '', 10);
    if (pageNum > 0) page = pageNum;

    const modalParam = getRouteParam('modal');
    const modalId = getRouteParam('modalId');

    if (modalParam === 'add') openAdd();
    await Promise.all([fetchMembers(), fetchGrants(), fetchPlace()]);

    if (modalParam === 'permissions' && canManage) {
      const member = members.find((m) => m.id === modalId);
      if (member) openPermissions(member);
      else closePermissions();
    }

    if (modalParam === 'remove') {
      const member = members.find((m) => m.id === modalId);
      if (member) {
        target = member;
        modal = 'remove';
      } else {
        closeModal();
      }
    }
  });

  const selectedUser = $derived(
    candidates.find((user) => user.id === selectedUserId),
  );
</script>

<header class="mb-8 flex items-start justify-between gap-4">
  <div>
    <h2 class="text-xl font-semibold">Members</h2>
    <p class="text-muted-foreground mt-2">
      {teamId
        ? "The people on this team. They have to be in the team's organization first."
        : 'The people in this organization. Adding someone also puts them on its default team.'}
    </p>
  </div>
  <IconButton label="Add Member" class="shrink-0" onclick={openAdd}>
    <Plus class="h-4 w-4" />
  </IconButton>
</header>

{#if isLoading}
  <ListSkeleton />
{:else if members.length === 0}
  <div class="py-12 text-center">
    <p class="text-muted-foreground text-lg">No members yet</p>
  </div>
{:else}
  <ul class="space-y-0">
    {#each members as member (member.id)}
      {@const user = users[member.userId]}
      <li class="border-border border-b">
        <div
          class="hover:bg-accent/50 flex items-center justify-between gap-4 px-2 py-4 transition-colors"
        >
          <div class="flex min-w-0 flex-col gap-1">
            <h3 class="text-foreground truncate text-lg font-semibold">
              {user?.name || '(no name)'}
            </h3>
            <p class="text-muted-foreground truncate text-sm">{user?.email}</p>
            <p class="text-muted-foreground text-xs">
              Added {new Date(member.createdAt).toLocaleDateString()}
              {#if canManage}
                · <span data-testid="permission-summary"
                  >{summary(member.userId)}</span
                >
              {/if}
            </p>
          </div>

          <div class="flex shrink-0 items-center gap-2">
            {#if canManage}
              <IconButton
                label={`Permissions for ${nameOf(user)}`}
                onclick={() => openPermissions(member)}
              >
                <Shield class="h-4 w-4" />
              </IconButton>
            {/if}
            <IconButton
              label={`Remove ${nameOf(user)}`}
              variant="destructive"
              onclick={() => openRemove(member)}
            >
              <UserMinus class="h-4 w-4" />
            </IconButton>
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
      fetchMembers();
    }}
  />
{/if}

<!-- Add Dialog -->
<Dialog.Root
  open={modal === 'add'}
  onOpenChange={(open) => {
    if (!open) closeModal();
  }}
>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>Add Member</Dialog.Title>
      <Dialog.Description>
        {#if isLoadingCandidates}
          Loading people...
        {:else if candidates.length === 0}
          {teamId
            ? "Everyone in this team's organization is already on it."
            : 'Every account is already in this organization.'}
        {:else}
          Choose who to add to this {place}.
        {/if}
      </Dialog.Description>
    </Dialog.Header>

    {#if candidates.length > 0}
      <div class="space-y-1.5">
        <Label for="member-user">Person</Label>
        <Select
          type="single"
          value={selectedUserId}
          onValueChange={(value) => (selectedUserId = value)}
        >
          <SelectTrigger id="member-user" class="w-full">
            {selectedUser ? nameOf(selectedUser) : 'Choose a person'}
          </SelectTrigger>
          <SelectContent>
            {#each candidates as user (user.id)}
              <SelectItem
                value={user.id}
                label={user.name ? `${user.name} (${user.email})` : user.email}
              />
            {/each}
          </SelectContent>
        </Select>
      </div>
    {/if}

    <Dialog.Footer>
      <Button variant="outline" onclick={closeModal}>Cancel</Button>
      <Button onclick={handleAdd} disabled={isSaving || !selectedUser}>
        {isSaving ? 'Adding...' : 'Add'}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<!-- Remove confirmation -->
<AlertDialog.Root
  open={modal === 'remove'}
  onOpenChange={(open) => {
    if (!open) closeModal();
  }}
>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>
        Remove {target ? nameOf(users[target.userId]) : ''}?
      </AlertDialog.Title>
      <AlertDialog.Description>
        {teamId
          ? 'They stay in the organization and on its other teams.'
          : "They are also removed from all of this organization's teams. Their account is not deleted."}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={isSaving}>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        onclick={handleRemove}
        disabled={isSaving}
        class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
      >
        {isSaving ? 'Removing...' : 'Remove'}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>

{#if permissionsFor}
  {@const person = users[permissionsFor.userId]}
  <PermissionDialog
    open={permissionsFor !== null}
    {organizationId}
    {teamId}
    {placeName}
    userId={permissionsFor.userId}
    personName={nameOf(person)}
    isOwner={permissionsFor.userId === ownerUserId}
    initial={permissionsOf(permissionsFor.userId)}
    {available}
    names={{
      ...allNames,
      ...Object.fromEntries(Object.values(users).map((u) => [u.id, nameOf(u)])),
    }}
    onClose={closePermissions}
    onSaved={async () => {
      await fetchGrants();
      closePermissions();
    }}
  />
{/if}
