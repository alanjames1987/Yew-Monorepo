<script lang="ts">
  // Creates an invitation and shows its link to copy. Yew
  // sends no email: whoever creates it shares the link.
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';
  import { Check, Copy } from 'lucide-svelte';

  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import { Label } from '$lib/components/ui/label';
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
  } from '$lib/components/ui/select';
  import { apiRequest, readAll, type ApiOne } from '$lib/resource';
  import { inviteUrl } from '$lib/invitation';

  interface Props {
    onCancel: () => void;
    // After one is made, so a list can refresh
    onCreated?: () => void;
  }

  let { onCancel, onCreated }: Props = $props();

  interface Organization {
    id: string;
    name: string;
    isDefault: boolean;
  }

  interface Team {
    id: string;
    name: string;
    isDefault: boolean;
  }

  let organizations = $state<Organization[]>([]);
  let teams = $state<Team[]>([]);
  let organizationId = $state('');
  let teamId = $state('');
  let email = $state('');
  let isCreating = $state(false);
  // The link of the invitation just made
  let link = $state<string | null>(null);
  let hasCopied = $state(false);

  const organization = $derived(
    organizations.find((o) => o.id === organizationId),
  );
  const team = $derived(teams.find((t) => t.id === teamId));

  async function loadTeams(forOrganizationId: string) {
    teams = [];
    teamId = '';
    try {
      teams = (
        await readAll<Team>('team', { organizationId: forOrganizationId })
      ).sort(
        (a, b) =>
          Number(b.isDefault) - Number(a.isDefault) ||
          a.name.localeCompare(b.name),
      );
      // Main is already chosen: everyone should be on a team
      teamId = teams.find((t) => t.isDefault)?.id ?? teams[0]?.id ?? '';
    } catch (error) {
      console.error(error);
      toast.error('Error', { description: 'Failed to load teams.' });
    }
  }

  function handleOrganizationChange(value: string) {
    organizationId = value;
    void loadTeams(value);
  }

  onMount(async () => {
    try {
      organizations = (await readAll<Organization>('organization')).sort(
        (a, b) =>
          Number(b.isDefault) - Number(a.isDefault) ||
          a.name.localeCompare(b.name),
      );
      const first = organizations[0]?.id;
      if (first) {
        handleOrganizationChange(first);
      }
    } catch (error) {
      console.error(error);
      toast.error('Error', { description: 'Failed to load organizations.' });
    }
  });

  async function handleCreate() {
    if (!email.trim()) {
      toast.error('Error', { description: 'Email is required.' });
      return;
    }
    if (!organizationId || !teamId) {
      toast.error('Error', {
        description: 'Choose an organization and a team.',
      });
      return;
    }

    isCreating = true;
    try {
      const data = await apiRequest<ApiOne<{ id: string }>>(
        'invitation',
        'POST',
        {
          email: email.trim(),
          organizationId,
          teamId,
        },
      );
      link = inviteUrl(data.result.id);
      onCreated?.();
    } catch (error) {
      toast.error('Error', {
        description:
          error instanceof Error ? error.message : 'Failed to invite.',
      });
    } finally {
      isCreating = false;
    }
  }

  async function handleCopy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      hasCopied = true;
      toast.success('Copied', { description: 'Invitation link copied.' });
      setTimeout(() => (hasCopied = false), 2000);
    } catch {
      toast.error('Error', { description: 'Copy the link by hand instead.' });
    }
  }

  function inviteAnother() {
    link = null;
    email = '';
  }
</script>

{#if link}
  <div class="space-y-4">
    <p class="text-muted-foreground text-sm">
      Send this link to <span class="text-foreground font-medium">{email}</span
      >. It works once: opening it lets them choose a password and join
      {organization?.name} on the {team?.name} team.
    </p>
    <div class="flex items-center gap-2">
      <Input
        value={link}
        readonly
        aria-label="Invitation link"
        data-testid="invitation-link"
        onfocus={(event) => (event.currentTarget as HTMLInputElement).select()}
      />
      <Button
        variant="outline"
        size="icon"
        onclick={handleCopy}
        aria-label={hasCopied ? 'Copied' : 'Copy link'}
      >
        {#if hasCopied}
          <Check class="h-4 w-4" />
        {:else}
          <Copy class="h-4 w-4" />
        {/if}
      </Button>
    </div>
    <div class="flex justify-end gap-2">
      <Button variant="outline" onclick={inviteAnother}>Invite Another</Button>
      <Button onclick={onCancel}>Done</Button>
    </div>
  </div>
{:else}
  <div class="space-y-4">
    <div class="space-y-1.5">
      <Label for="invite-email">Email</Label>
      <Input
        id="invite-email"
        type="email"
        bind:value={email}
        placeholder="jane@example.com"
      />
    </div>

    <div class="space-y-1.5">
      <Label id="invite-organization-label">Organization</Label>
      <Select
        type="single"
        value={organizationId}
        onValueChange={handleOrganizationChange}
      >
        <SelectTrigger
          class="w-full"
          aria-labelledby="invite-organization-label"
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
      <Label id="invite-team-label">Team</Label>
      <Select type="single" bind:value={teamId}>
        <SelectTrigger class="w-full" aria-labelledby="invite-team-label">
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

    <div class="flex justify-end gap-2">
      <Button variant="outline" onclick={onCancel}>Cancel</Button>
      <Button onclick={handleCreate} disabled={isCreating}>
        {isCreating ? 'Creating...' : 'Create Invitation'}
      </Button>
    </div>
  </div>
{/if}
