<script lang="ts">
  import { Toaster } from '$lib/components/ui/sonner';
  import NamedList from '$lib/components/NamedList.svelte';
</script>

<Toaster />

<div class="bg-background min-h-screen">
  <div class="text-foreground mx-auto max-w-4xl p-6">
    <NamedList
      resource="organization"
      title="Organizations"
      heading="h1"
      description="Every organization on this instance. New accounts join the default one, and everyone in it shares its configs and content. No permissions yet - any signed-in user can manage all of them. Organizations can't be deleted yet."
      createDescription="Creates the organization and its Main team, with you on both."
    />
  </div>
</div>
