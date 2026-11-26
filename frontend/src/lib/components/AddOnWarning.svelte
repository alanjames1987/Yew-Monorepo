<!--
  Warns when an optional add-on that isn't an integration (today, the
  agent) isn't installed or isn't answering, and links to its setup guide.
  Integrations report this themselves - see IntegrationAvailabilityNotice. `statusPath` is a
  backend endpoint returning { result: { configured, reachable } }.
  Renders nothing while loading, when the add-on is fine, or if the status
  check itself fails (so a backend hiccup never shows a false warning).
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import AddOnNotice from '$lib/components/AddOnNotice.svelte';
  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';

  interface Props {
    statusPath: string;
    // e.g. "agent"
    name: string;
    docsUrl: string;
    // What the user can't do until it's installed.
    notInstalledText: string;
    // What stops working while it's down.
    notRespondingText: string;
  }

  let {
    statusPath,
    name,
    docsUrl,
    notInstalledText,
    notRespondingText,
  }: Props = $props();

  interface AddOnStatus {
    configured: boolean;
    reachable: boolean;
  }

  let status = $state<AddOnStatus | null>(null);

  onMount(async () => {
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}${statusPath}`,
      );
      if (!response.ok) {
        return;
      }
      const data = await response.json();
      const result = data?.result;
      if (
        typeof result?.configured === 'boolean' &&
        typeof result?.reachable === 'boolean'
      ) {
        status = result;
      }
    } catch {
      // No warning rather than a wrong one.
    }
  });
</script>

{#if status && !(status.configured && status.reachable)}
  <AddOnNotice
    title={status.configured
      ? `The ${name} isn't responding`
      : `The ${name} isn't installed`}
    message={status.configured ? notRespondingText : notInstalledText}
    href={docsUrl}
    linkText={status.configured
      ? `Troubleshoot the ${name}`
      : `How to install the ${name}`}
  />
{/if}
