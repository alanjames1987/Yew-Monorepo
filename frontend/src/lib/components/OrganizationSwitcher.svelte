<script lang="ts">
  // Which organization this tab is in (Trello ejNdM3Ei). Everything the app
  // shows and does is in that one organization; switching reloads the page
  // in the other one. Shown only to someone in more than one.
  import { onMount } from 'svelte';
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
  } from '$lib/components/ui/select';
  import {
    activeOrganizationId,
    chooseOrganization,
    loadMemberships,
    switchOrganization,
    type OrganizationChoice,
  } from '$lib/active-organization';

  let organizations = $state<OrganizationChoice[]>([]);
  let value = $state(activeOrganizationId() ?? '');

  const selected = $derived(organizations.find((o) => o.id === value));

  onMount(async () => {
    organizations = (await loadMemberships())
      .slice()
      .sort(
        (a, b) =>
          Number(b.isDefault) - Number(a.isDefault) ||
          a.name.localeCompare(b.name),
      );
    // The same choice the route guard makes, whichever of them gets here
    // first: the organization in the address if they're in it, else the
    // last one used, else the default
    value = chooseOrganization(organizations) ?? '';
  });

  function onChange(next: string) {
    if (next && next !== activeOrganizationId()) {
      switchOrganization(next);
    }
  }
</script>

{#if organizations.length > 1}
  <div class="px-2 pt-2">
    <Select type="single" {value} onValueChange={onChange}>
      <SelectTrigger
        class="w-full"
        aria-label="Organization"
        data-testid="organization-switcher"
      >
        <span class="truncate"
          >{selected?.name ?? 'Choose an organization'}</span
        >
      </SelectTrigger>
      <SelectContent>
        {#each organizations as organization (organization.id)}
          <SelectItem
            value={organization.id}
            label={organization.name}
            data-testid="organization-switcher-option"
          />
        {/each}
      </SelectContent>
    </Select>
  </div>
{:else if selected}
  <p
    class="text-muted-foreground px-4 pt-2 text-xs"
    data-testid="organization-name"
  >
    {selected.name}
  </p>
{/if}
