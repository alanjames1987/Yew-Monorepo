<script lang="ts">
  import { onMount } from 'svelte';
  import { push } from 'svelte-spa-router';
  import { ArrowLeft } from 'lucide-svelte';

  import { apiRequest } from '$lib/resource';
  import IconButton from '$lib/components/IconButton.svelte';
  import { Card } from '$lib/components/ui/card';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import { Toaster } from '$lib/components/ui/sonner';
  import MemberList from '$lib/components/MemberList.svelte';

  let { params = { id: '' } }: { params: { id: string } } = $props();

  let team = $state<{
    id: string;
    organizationId: string;
    name: string;
  } | null>(null);
  let organizationName = $state('');
  let hasError = $state(false);

  onMount(async () => {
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
      <MemberList organizationId={team.organizationId} teamId={team.id} />
    {/if}
  </div>
</div>
