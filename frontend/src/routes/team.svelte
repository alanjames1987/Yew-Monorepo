<script lang="ts">
  // The teams in the organization this tab is in (Trello ejNdM3Ei). Another
  // organization's teams are a switch away, in the sidebar.
  import { Toaster } from '$lib/components/ui/sonner';
  import NamedList from '$lib/components/NamedList.svelte';
</script>

<Toaster />

<div class="bg-background min-h-screen">
  <div class="text-foreground mx-auto max-w-4xl p-6">
    <NamedList
      resource="team"
      title="Teams"
      heading="h1"
      description="Teams group people within this organization. Everyone who joins it is put on its default team."
      createDescription="Creates an empty team in this organization."
      deleteDescription="This deletes the team and takes everyone off it. They stay in the organization. This cannot be undone."
    />
  </div>
</div>
