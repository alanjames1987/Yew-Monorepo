<!--
  Shown for any integration that reports it can't run on this install
  (its optional checkAvailability() on the backend - see
  IntegrationAvailability in backend/src/integration/_base/main.ts). The
  text and link come from the integration, so nothing here is specific to
  one integration.
-->
<script lang="ts">
  import AddOnNotice from '$lib/components/AddOnNotice.svelte';
  import type { IntegrationAvailability } from '$lib/integration-availability';

  interface Props {
    availability?: IntegrationAvailability | null;
  }

  let { availability }: Props = $props();
</script>

{#if availability && availability.available === false}
  <AddOnNotice
    title={availability.title ?? "This integration can't run on this install"}
    message={availability.message}
    href={availability.docsUrl}
  />
{/if}
