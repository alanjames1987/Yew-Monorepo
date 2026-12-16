<script lang="ts">
  // Invitations nobody has used yet: copy a link again, or
  // revoke it so it stops working. Shows yours, and with
  // invitation.readMany.others everyone's in your organizations.
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';
  import { Copy, Trash2 } from 'lucide-svelte';

  import IconButton from '$lib/components/IconButton.svelte';
  import ListPagination from '$lib/components/ListPagination.svelte';
  import ListSkeleton from '$lib/components/ListSkeleton.svelte';
  import * as AlertDialog from '$lib/components/ui/alert-dialog';
  import { apiRequest, type ApiMany } from '$lib/resource';
  import { inviteUrl } from '$lib/invitation';

  interface Invitation {
    id: string;
    email: string;
    organizationName: string;
    teamName: string;
    createdByName: string;
    createdAt: string;
  }

  let invitations = $state<Invitation[]>([]);
  let isLoading = $state(true);
  let page = $state(1);
  let total = $state(0);
  const perPage = 10;

  let revoking = $state<Invitation | null>(null);
  let isRevoking = $state(false);

  export async function refresh() {
    isLoading = true;
    try {
      const query = new URLSearchParams({
        skip: String((page - 1) * perPage),
        limit: String(perPage),
      });
      const data = await apiRequest<ApiMany<Invitation>>(`invitation?${query}`);
      invitations = data.results;
      total = data.pagination.total;
    } catch (error) {
      console.error(error);
      toast.error('Error', { description: 'Failed to load invitations.' });
    } finally {
      isLoading = false;
    }
  }

  async function copy(invitation: Invitation) {
    try {
      await navigator.clipboard.writeText(inviteUrl(invitation.id));
      toast.success('Copied', {
        description: `Invitation link for ${invitation.email} copied.`,
      });
    } catch {
      toast.error('Error', { description: 'Could not copy the link.' });
    }
  }

  async function revoke() {
    if (!revoking) return;
    isRevoking = true;
    try {
      await apiRequest(`invitation/${revoking.id}`, 'DELETE');
      toast.success('Revoked', {
        description: `The invitation for ${revoking.email} no longer works.`,
      });
      revoking = null;
      await refresh();
    } catch (error) {
      toast.error('Error', {
        description:
          error instanceof Error ? error.message : 'Failed to revoke.',
      });
    } finally {
      isRevoking = false;
    }
  }

  onMount(refresh);
</script>

{#if isLoading}
  <ListSkeleton />
{:else if invitations.length === 0}
  <div class="py-12 text-center">
    <p class="text-muted-foreground text-lg">No pending invitations</p>
  </div>
{:else}
  <ul class="space-y-0" data-testid="pending-invitations">
    {#each invitations as invitation (invitation.id)}
      <li class="border-border border-b">
        <div
          class="hover:bg-accent/50 flex items-center justify-between gap-4 px-2 py-4 transition-colors"
        >
          <div class="flex min-w-0 flex-col gap-1">
            <h2 class="text-foreground truncate text-lg font-semibold">
              {invitation.email}
            </h2>
            <p class="text-muted-foreground text-sm">
              Joins {invitation.organizationName} on the {invitation.teamName} team
            </p>
            <p class="text-muted-foreground text-xs">
              Invited by {invitation.createdByName || 'someone'} on
              {new Date(invitation.createdAt).toLocaleDateString()}
            </p>
          </div>

          <div class="flex shrink-0 items-center gap-2">
            <IconButton
              label={`Copy link for ${invitation.email}`}
              onclick={() => copy(invitation)}
            >
              <Copy class="h-4 w-4" />
            </IconButton>
            <IconButton
              label={`Revoke invitation for ${invitation.email}`}
              variant="destructive"
              onclick={() => (revoking = invitation)}
            >
              <Trash2 class="h-4 w-4" />
            </IconButton>
          </div>
        </div>
      </li>
    {/each}
  </ul>

  <ListPagination
    {page}
    {total}
    {perPage}
    onPageChange={(newPage) => {
      page = newPage;
      refresh();
    }}
  />
{/if}

<AlertDialog.Root
  open={revoking !== null}
  onOpenChange={(open) => {
    if (!open) revoking = null;
  }}
>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title
        >Revoke the invitation for {revoking?.email}?</AlertDialog.Title
      >
      <AlertDialog.Description>
        The link stops working. You can invite them again later.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={isRevoking}>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        onclick={revoke}
        disabled={isRevoking}
        class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
      >
        {isRevoking ? 'Revoking...' : 'Revoke'}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
