<script lang="ts">
  // The organization a new config is created in. Shown only to someone in
  // more than one organization: with one, there's nothing to choose and the
  // page sends that one's id itself.
  import { Label } from '$lib/components/ui/label';
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
  } from '$lib/components/ui/select';
  import type { Organization } from '$lib/organizations.svelte';

  interface Props {
    organizations: Organization[];
    value: string;
    id?: string;
    testId?: string;
  }

  let {
    organizations,
    value = $bindable(),
    id = 'config-organization',
    testId = 'config-organization-select',
  }: Props = $props();

  const selected = $derived(organizations.find((o) => o.id === value));
</script>

{#if organizations.length > 1}
  <div class="space-y-1.5">
    <Label id={`${id}-label`}>Organization</Label>
    <Select type="single" bind:value>
      <SelectTrigger
        class="w-full"
        aria-labelledby={`${id}-label`}
        data-testid={testId}
      >
        <span class="truncate">
          {selected?.name ?? 'Choose an organization'}
        </span>
      </SelectTrigger>
      <SelectContent>
        {#each organizations as organization (organization.id)}
          <SelectItem value={organization.id} label={organization.name} />
        {/each}
      </SelectContent>
    </Select>
  </div>
{/if}
