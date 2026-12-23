<script lang="ts">
  import { onMount } from 'svelte';
  import { push } from 'svelte-spa-router';
  import { ArrowLeft } from 'lucide-svelte';

  import { apiRequest, type ApiOne } from '$lib/resource';
  import IconButton from '$lib/components/IconButton.svelte';
  import { Card } from '$lib/components/ui/card';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import { Toaster } from '$lib/components/ui/sonner';
  import {
    followRouteQuery,
    getLiveRouteParam,
    updateRouteQuery,
  } from '$lib/url';
  import { Tabs, TabsList, TabsTrigger } from '$lib/components/ui/tabs';
  import MemberList from '$lib/components/MemberList.svelte';
  import TeamIntegrations from '$lib/components/TeamIntegrations.svelte';

  let { params = { id: '' } }: { params: { id: string } } = $props();

  let team = $state<{
    id: string;
    organizationId: string;
    name: string;
  } | null>(null);
  let organizationName = $state('');
  let hasError = $state(false);
  let tab = $state('members');

  function handleTabChange(value: string) {
    tab = value;
    // the page and modal belong to the tab being left
    updateRouteQuery({
      tab: value === 'members' ? null : value,
      page: null,
      modal: null,
      modalId: null,
    });
  }

  /** The tab the address asks for */
  function applyRouteTab() {
    tab =
      getLiveRouteParam('tab') === 'integrations' ? 'integrations' : 'members';
  }

  // Back, forward and an edited address switch to the tab the address names
  $effect(() => followRouteQuery(applyRouteTab));

  onMount(async () => {
    applyRouteTab();
    try {
      const result = (
        await apiRequest<
          ApiOne<{ id: string; organizationId: string; name: string }>
        >(`team/${params.id}`)
      ).result;
      organizationName = (
        await apiRequest<ApiOne<{ name: string }>>(
          `organization/${result.organizationId}`,
        )
      ).result.name;
      team = result;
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
      label={`Back to ${team ? organizationName : 'Organizations'}`}
      class="mb-6"
      onclick={() =>
        push(team ? `/organization/${team.organizationId}` : '/organization')}
    >
      <ArrowLeft class="h-4 w-4" />
    </IconButton>

    {#if hasError}
      <Card class="p-8 text-center">
        <h2 class="text-xl font-bold">Team Not Found</h2>
      </Card>
    {:else if !team}
      <Skeleton class="h-9 w-64" />
    {:else}
      <h1 class="mb-6 text-3xl font-bold tracking-tight md:text-4xl">
        {team.name}
      </h1>
      <Tabs value={tab} onValueChange={handleTabChange} class="mb-6">
        <TabsList>
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="integrations">Integrations</TabsTrigger>
        </TabsList>
      </Tabs>

      {#if tab === 'integrations'}
        <TeamIntegrations teamId={team.id} />
      {:else}
        <MemberList organizationId={team.organizationId} teamId={team.id} />
      {/if}
    {/if}
  </div>
</div>
