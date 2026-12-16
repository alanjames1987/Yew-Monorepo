<script lang="ts">
  // Which teams an integration is shared with (Trello 8rgMr2wW). Its owner
  // shares it with a team, like a GitHub repo; everyone on the team can then
  // read and search it, and only the owner changes it (Trello pdbQfza6).
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';
  import { Plus, X } from 'lucide-svelte';

  import { apiRequest, readAll, type ApiMany } from '$lib/resource';
  import { Button } from '$lib/components/ui/button';
  import { Card } from '$lib/components/ui/card';
  import { Label } from '$lib/components/ui/label';
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
  } from '$lib/components/ui/select';
  import * as Dialog from '$lib/components/ui/dialog';
  import IconButton from '$lib/components/IconButton.svelte';

  interface Share {
    id: string;
    teamId: string;
    teamName: string;
    organizationId: string;
  }
  interface Team {
    id: string;
    name: string;
    organizationId: string;
  }

  let {
    userIntegrationId,
    isOwner,
  }: { userIntegrationId: string; isOwner: boolean } = $props();

  let shares = $state<Share[]>([]);
  let teams = $state<Team[]>([]);
  let organizations = $state<Record<string, string>>({});
  let isOpen = $state(false);
  let selectedId = $state('');
  let isSaving = $state(false);

  const available = $derived(
    teams.filter((t) => !shares.some((s) => s.teamId === t.id)),
  );
  const selected = $derived(available.find((t) => t.id === selectedId));

  function teamLabel(name: string, organizationId: string) {
    const organization = organizations[organizationId];
    return organization ? `${name} (${organization})` : name;
  }

  function showError(error: unknown) {
    console.error(error);
    toast.error('Error', {
      description: error instanceof Error ? error.message : String(error),
    });
  }

  async function load() {
    try {
      shares = (
        await apiRequest<ApiMany<Share>>(
          `team-user-integration?userIntegrationId=${userIntegrationId}`,
        )
      ).results;
    } catch (error) {
      showError(error);
    }
  }

  async function openShare() {
    isOpen = true;
    selectedId = '';
    try {
      const [allTeams, allOrganizations] = await Promise.all([
        readAll<Team>('team'),
        readAll<{ id: string; name: string }>('organization'),
      ]);
      organizations = Object.fromEntries(
        allOrganizations.map((o) => [o.id, o.name]),
      );
      teams = allTeams.sort((a, b) =>
        teamLabel(a.name, a.organizationId).localeCompare(
          teamLabel(b.name, b.organizationId),
        ),
      );
    } catch (error) {
      showError(error);
    }
  }

  async function handleShare() {
    isSaving = true;
    try {
      await apiRequest('team-user-integration', 'POST', {
        teamId: selectedId,
        userIntegrationId,
      });
      toast.success('Success', { description: 'Shared with the team.' });
      isOpen = false;
      await load();
    } catch (error) {
      showError(error);
    } finally {
      isSaving = false;
    }
  }

  async function unshare(share: Share) {
    try {
      await apiRequest(`team-user-integration/${share.id}`, 'DELETE');
      toast.success('Success', {
        description: `No longer shared with ${share.teamName}.`,
      });
      await load();
    } catch (error) {
      showError(error);
    }
  }

  onMount(load);
</script>

<Card class="mt-4 p-6">
  <div class="mb-4 flex items-start justify-between gap-4">
    <div>
      <h3 class="text-lg font-semibold">Shared With Teams</h3>
      <p class="text-muted-foreground mt-1 text-sm">
        {isOwner
          ? 'Only you see this integration until you share it with a team. Everyone on the team can then read and search it; only you can change it.'
          : 'The teams its owner shared it with.'}
      </p>
    </div>
    {#if isOwner}
      <IconButton
        label="Share With a Team"
        class="shrink-0"
        onclick={openShare}
      >
        <Plus class="h-4 w-4" />
      </IconButton>
    {/if}
  </div>

  {#if shares.length === 0}
    <p class="text-muted-foreground text-sm">Not shared with any team.</p>
  {:else}
    <ul class="flex flex-wrap gap-2">
      {#each shares as share (share.id)}
        <li
          class="bg-muted flex items-center gap-1 rounded-full py-1 pr-1 pl-3 text-sm"
        >
          <a href={`/#/team/${share.teamId}`} class="hover:underline">
            {share.teamName}
          </a>
          {#if isOwner}
            <button
              type="button"
              class="hover:bg-background rounded-full p-1"
              aria-label={`Stop sharing with ${share.teamName}`}
              onclick={() => unshare(share)}
            >
              <X class="h-3 w-3" />
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</Card>

<Dialog.Root bind:open={isOpen}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>Share With a Team</Dialog.Title>
      <Dialog.Description>
        {available.length === 0
          ? 'It is already shared with every team you can see.'
          : 'Everyone on the team can then do with it what the team’s permissions allow.'}
      </Dialog.Description>
    </Dialog.Header>
    {#if available.length > 0}
      <div class="space-y-1.5">
        <Label for="share-team">Team</Label>
        <Select
          type="single"
          value={selectedId}
          onValueChange={(value) => (selectedId = value)}
        >
          <SelectTrigger id="share-team" class="w-full">
            {selected
              ? teamLabel(selected.name, selected.organizationId)
              : 'Choose a team'}
          </SelectTrigger>
          <SelectContent>
            {#each available as team (team.id)}
              <SelectItem
                value={team.id}
                label={teamLabel(team.name, team.organizationId)}
              />
            {/each}
          </SelectContent>
        </Select>
      </div>
    {/if}
    <Dialog.Footer>
      <Button variant="outline" onclick={() => (isOpen = false)}>Cancel</Button>
      <Button onclick={handleShare} disabled={isSaving || !selected}>
        {isSaving ? 'Sharing...' : 'Share'}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
