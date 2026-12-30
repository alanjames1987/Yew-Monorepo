<script lang="ts">
  // Creates an invitation and shows its link to copy. Canknowpy
  // sends no email: whoever creates it shares the link. The person joins
  // only when they accept, whether they're new or already have an account.
  import { toast } from 'svelte-sonner';
  import { Check, Copy } from 'lucide-svelte';

  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import { Label } from '$lib/components/ui/label';
  import OrganizationTeamSelect, {
    type Team,
  } from '$lib/components/OrganizationTeamSelect.svelte';
  import { apiRequest, type ApiOne } from '$lib/resource';
  import { inviteUrl } from '$lib/invitation';
  import type { Organization } from '$lib/organizations.svelte';

  interface Props {
    onCancel: () => void;
    // After one is made, so a list can refresh
    onCreated?: () => void;
  }

  let { onCancel, onCreated }: Props = $props();

  let organization = $state<Organization | undefined>();
  let team = $state<Team | undefined>();
  let email = $state('');
  let isCreating = $state(false);
  // The link of the invitation just made
  let link = $state<string | null>(null);
  let hasCopied = $state(false);

  async function handleCreate() {
    if (!email.trim()) {
      toast.error('Error', { description: 'Email is required.' });
      return;
    }
    if (!organization || !team) {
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
          teamId: team.id,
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
      >. It works once, for 7 days: opening it lets them accept and join
      {organization?.name} on the {team?.name} team, signing up first if they're new.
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

    <OrganizationTeamSelect idPrefix="invite" bind:organization bind:team />

    <div class="flex justify-end gap-2">
      <Button variant="outline" onclick={onCancel}>Cancel</Button>
      <Button onclick={handleCreate} disabled={isCreating}>
        {isCreating ? 'Creating...' : 'Create Invitation'}
      </Button>
    </div>
  </div>
{/if}
