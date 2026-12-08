<script lang="ts">
  import { onMount } from 'svelte';
  import { push } from 'svelte-spa-router';
  import { ArrowLeft } from 'lucide-svelte';

  import { apiRequest } from '$lib/resource';
  import IconButton from '$lib/components/IconButton.svelte';
  import { Card } from '$lib/components/ui/card';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import { Toaster } from '$lib/components/ui/sonner';
  import { getRouteParam, updateRouteQuery } from '$lib/url';
  import { Tabs, TabsList, TabsTrigger } from '$lib/components/ui/tabs';
  import MemberList from '$lib/components/MemberList.svelte';
  import TeamPermissions from '$lib/components/TeamPermissions.svelte';
  import TeamIntegrations from '$lib/components/TeamIntegrations.svelte';
  import TeamConfigs from '$lib/components/TeamConfigs.svelte';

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

  onMount(async () => {
    const tabParam = getRouteParam('tab');
    if (
      tabParam === 'permissions' ||
      tabParam === 'integrations' ||
      tabParam === 'configs'
    ) {
      tab = tabParam;
    }
    try {
      const result = (await apiRequest(`team/${params.id}`)).result;
      organizationName = (
        await apiRequest(`organization/${result.organizationId}`)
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
          <TabsTrigger value="permissions">Permissions</TabsTrigger>
          <TabsTrigger value="integrations">Integrations</TabsTrigger>
          <TabsTrigger value="configs">Configs</TabsTrigger>
        </TabsList>
      </Tabs>

      {#if tab === 'permissions'}
        <TeamPermissions teamId={team.id} />
      {:else if tab === 'integrations'}
        <TeamIntegrations teamId={team.id} />
      {:else if tab === 'configs'}
        <TeamConfigs teamId={team.id} />
      {:else}
        <MemberList organizationId={team.organizationId} teamId={team.id} />
      {/if}
    {/if}
  </div>
</div>
