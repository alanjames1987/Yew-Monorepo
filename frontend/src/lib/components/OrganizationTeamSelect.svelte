<script lang="ts" module>
  export interface Team {
    id: string;
    name: string;
    isDefault: boolean;
  }
</script>

<script lang="ts">
  // Where someone new goes: an organization and one of its teams. Used by
  // invitations and by accounts made directly; both also join the
  // organization's Main team. Starts on the default organization and its
  // Main team, or keeps what was already picked.
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';

  import { Label } from '$lib/components/ui/label';
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
  } from '$lib/components/ui/select';
  import { readAll } from '$lib/resource';
  import {
    loadOrganizations,
    type Organization,
  } from '$lib/organizations.svelte';

  interface Props {
    organization: Organization | undefined;
    team: Team | undefined;
    // Prefix for the label ids and test ids, e.g. 'invite'
    idPrefix: string;
  }

  let {
    organization = $bindable(),
    team = $bindable(),
    idPrefix,
  }: Props = $props();

  let organizations = $state<Organization[]>([]);
  let teams = $state<Team[]>([]);

  async function loadTeams(forOrganizationId: string, keepTeamId?: string) {
    teams = [];
    team = undefined;
    try {
      const loaded = (
        await readAll<Team>('team', { organizationId: forOrganizationId })
      ).sort(
        (a, b) =>
          Number(b.isDefault) - Number(a.isDefault) ||
          a.name.localeCompare(b.name),
      );
      // Another organization was picked meanwhile
      if (organization?.id !== forOrganizationId) return;
      teams = loaded;
      // Main is already chosen: everyone should be on a team
      team =
        teams.find((t) => t.id === keepTeamId) ??
        teams.find((t) => t.isDefault) ??
        teams[0];
    } catch (error) {
      console.error(error);
      toast.error('Error', { description: 'Failed to load teams.' });
    }
  }

  function handleOrganizationChange(value: string, keepTeamId?: string) {
    organization = organizations.find((o) => o.id === value);
    void loadTeams(value, keepTeamId);
  }

  function handleTeamChange(value: string) {
    team = teams.find((t) => t.id === value);
  }

  onMount(async () => {
    try {
      organizations = await loadOrganizations();
      const picked = organizations.find((o) => o.id === organization?.id);
      const first = picked?.id ?? organizations[0]?.id;
      if (first) {
        handleOrganizationChange(first, picked ? team?.id : undefined);
      }
    } catch (error) {
      console.error(error);
      toast.error('Error', { description: 'Failed to load organizations.' });
    }
  });
</script>

<div class="space-y-1.5">
  <Label id={`${idPrefix}-organization-label`}>Organization</Label>
  <Select
    type="single"
    value={organization?.id ?? ''}
    onValueChange={(value) => handleOrganizationChange(value)}
  >
    <SelectTrigger
      class="w-full"
      aria-labelledby={`${idPrefix}-organization-label`}
      data-testid={`${idPrefix}-organization-select`}
    >
      <span class="truncate">
        {organization?.name ?? 'Choose an organization'}
      </span>
    </SelectTrigger>
    <SelectContent>
      {#each organizations as option (option.id)}
        <SelectItem value={option.id} label={option.name} />
      {/each}
    </SelectContent>
  </Select>
</div>

<div class="space-y-1.5">
  <Label id={`${idPrefix}-team-label`}>Team</Label>
  <Select type="single" value={team?.id ?? ''} onValueChange={handleTeamChange}>
    <SelectTrigger
      class="w-full"
      aria-labelledby={`${idPrefix}-team-label`}
      data-testid={`${idPrefix}-team-select`}
    >
      <span class="truncate">{team?.name ?? 'Choose a team'}</span>
    </SelectTrigger>
    <SelectContent>
      {#each teams as option (option.id)}
        <SelectItem value={option.id} label={option.name} />
      {/each}
    </SelectContent>
  </Select>
  {#if team && !team.isDefault}
    <p class="text-muted-foreground text-xs">
      They also join the organization's default team.
    </p>
  {/if}
</div>
