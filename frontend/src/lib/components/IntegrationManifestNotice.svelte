<!--
  Shown for any integration whose manifest has a "notice" (e.g. Hello World:
  "For testing only"). The text comes from the integration, so nothing here
  is specific to one integration. Informational only - availability is
  IntegrationAvailabilityNotice's job.
-->
<script lang="ts">
  import AddOnNotice from '$lib/components/AddOnNotice.svelte';
  import type { IntegrationNotice } from '$lib/integration-availability';

  interface Props {
    notice?: IntegrationNotice | null;
  }

  let { notice }: Props = $props();
</script>

{#if notice?.title}
  <AddOnNotice title={notice.title} message={notice.message} />
{/if}
