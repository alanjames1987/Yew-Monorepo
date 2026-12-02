<script lang="ts">
  // Teams, one organization at a time. The organization is picked from a
  // dropdown and kept in the URL (?organization=id) so a reload keeps it;
  // without one, the default organization is shown.
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';

  import { getRouteParam, updateRouteQuery } from '$lib/url';
  import { readAll } from '$lib/resource';
  import { Toaster } from '$lib/components/ui/sonner';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
  } from '$lib/components/ui/select';
  import NamedList from '$lib/components/NamedList.svelte';

  interface Organization {
    id: string;
    name: string;
    isDefault: boolean;
  }

  let organizations = $state<Organization[]>([]);
  let organizationId = $state('');
  let isLoading = $state(true);

  const selected = $derived(organizations.find((o) => o.id === organizationId));

  function handleOrganizationChange(value: string) {
    organizationId = value;
    const isDefault = organizations.find((o) => o.id === value)?.isDefault;
    // the page and any open modal belonged to the previous organization
    updateRouteQuery({
      organization: isDefault ? null : value,
      page: null,
      modal: null,
      modalId: null,
    });
  }

  onMount(async () => {
    try {
      organizations = (await readAll<Organization>('organization')).sort(
        (a, b) =>
          Number(b.isDefault) - Number(a.isDefault) ||
          a.name.localeCompare(b.name),
      );
      const fromUrl = getRouteParam('organization');
      organizationId =
        organizations.find((o) => o.id === fromUrl)?.id ??
        organizations.find((o) => o.isDefault)?.id ??
        organizations[0]?.id ??
        '';
    } catch (error) {
      console.error(error);
      toast.error('Error', {
        description: 'Failed to load organizations.',
      });
    } finally {
      isLoading = false;
    }
  });
</script>

<Toaster />

<div class="bg-background min-h-screen">
  <div class="text-foreground mx-auto max-w-4xl p-6">
    <header class="mb-6">
      <h1 class="text-3xl font-bold tracking-tight md:text-4xl">Teams</h1>
      <p class="text-muted-foreground mt-2">
        Teams group people within an organization. Choose an organization to see
        and manage its teams.
      </p>
    </header>

    <div class="mb-8 flex items-center gap-3">
      <span class="text-muted-foreground text-sm" id="team-organization-label"
        >Organization</span
      >
      {#if isLoading}
        <Skeleton class="h-9 w-full sm:w-72" />
      {:else}
        <Select
          type="single"
          value={organizationId}
          onValueChange={handleOrganizationChange}
        >
          <SelectTrigger
            class="w-full sm:w-72"
            aria-labelledby="team-organization-label"
            data-testid="team-organization-select"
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
      {/if}
    </div>

    {#if selected}
      <!-- Remount per organization so the list reloads -->
      {#key selected.id}
        <NamedList
          resource="team"
          title={`Teams in ${selected.name}`}
          description="Everyone who joins the organization is put on its default team."
          organizationId={selected.id}
          createDescription="Creates an empty team in this organization."
          deleteDescription="This deletes the team and takes everyone off it. They stay in the organization. This cannot be undone."
        />
      {/key}
    {:else if !isLoading}
      <p class="text-muted-foreground py-12 text-center">
        There are no organizations yet.
      </p>
    {/if}
  </div>
</div>
