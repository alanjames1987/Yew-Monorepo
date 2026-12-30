<script lang="ts">
  import { onMount } from 'svelte';
  import { push } from 'svelte-spa-router';
  import { ArrowLeft } from 'lucide-svelte';

  import {
    followRouteQuery,
    getLiveRouteParam,
    updateRouteQuery,
  } from '$lib/url';
  import { apiRequest, type ApiOne } from '$lib/resource';
  import { enterOrganization } from '$lib/active-organization';
  import IconButton from '$lib/components/IconButton.svelte';
  import { Card } from '$lib/components/ui/card';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import { Toaster } from '$lib/components/ui/sonner';
  import { Tabs, TabsList, TabsTrigger } from '$lib/components/ui/tabs';
  import MemberList from '$lib/components/MemberList.svelte';
  import NamedList from '$lib/components/NamedList.svelte';

  let { params = { id: '' } }: { params: { id: string } } = $props();

  let organization = $state<{ id: string; name: string } | null>(null);
  let hasError = $state(false);
  let tab = $state('teams');

  function handleTabChange(value: string) {
    tab = value;
    // the page and modal belong to the tab being left
    updateRouteQuery({
      tab: value === 'teams' ? null : value,
      page: null,
      modal: null,
      modalId: null,
    });
  }

  /** The tab the address asks for */
  function applyRouteTab() {
    tab = getLiveRouteParam('tab') === 'members' ? 'members' : 'teams';
  }

  // Back, forward and an edited address switch to the tab the address names
  $effect(() => followRouteQuery(applyRouteTab));

  onMount(async () => {
    // Its teams and members are read in the organization the tab is in
    if (!(await enterOrganization(params.id))) {
      return;
    }
    applyRouteTab();
    try {
      organization = (
        await apiRequest<ApiOne<{ id: string; name: string }>>(
          `organization/${params.id}`,
        )
      ).result;
    } catch (error) {
      console.error(error);
      hasError = true;
    }
  });
</script>

<Toaster />

<div class="bg-background min-h-screen">
  <div class="text-foreground mx-auto max-w-4xl p-6">
    <IconButton
      label="Back to Organizations"
      class="mb-6"
      onclick={() => push('/organization')}
    >
      <ArrowLeft class="h-4 w-4" />
    </IconButton>

    {#if hasError}
      <Card class="p-8 text-center">
        <h2 class="text-xl font-bold">Organization Not Found</h2>
      </Card>
    {:else if !organization}
      <Skeleton class="h-9 w-64" />
    {:else}
      <h1 class="mb-6 text-3xl font-bold tracking-tight md:text-4xl">
        {organization.name}
      </h1>

      <Tabs value={tab} onValueChange={handleTabChange} class="mb-6">
        <TabsList>
          <TabsTrigger value="teams">Teams</TabsTrigger>
          <TabsTrigger value="members">Members</TabsTrigger>
        </TabsList>
      </Tabs>

      <!-- Not TabsContent: only the open tab may be mounted, because both
           lists keep their page and modal in the same URL params. -->
      {#if tab === 'members'}
        <MemberList organizationId={organization.id} />
      {:else}
        <NamedList
          resource="team"
          title="Teams"
          description="The teams in this organization. Everyone who joins the organization is put on the default one."
          organizationId={organization.id}
          createDescription="Creates an empty team in this organization."
          deleteDescription="This deletes the team and takes everyone off it. They stay in the organization. This cannot be undone."
        />
      {/if}
    {/if}
  </div>
</div>
