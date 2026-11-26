<!--
  Warns when an optional add-on (the agent, the web crawler) isn't installed
  or isn't answering, and links to its setup guide. `statusPath` is a
  backend endpoint returning { result: { configured, reachable } }.
  Renders nothing while loading, when the add-on is fine, or if the status
  check itself fails (so a backend hiccup never shows a false warning).
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { AlertTriangle } from 'lucide-svelte';

  import * as Card from '$lib/components/ui/card';
  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';

  interface Props {
    statusPath: string;
    // e.g. "agent", "web crawler"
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
  <Card.Root
    class="mb-6 border-yellow-200 bg-yellow-50 dark:border-yellow-800 dark:bg-yellow-950/20"
  >
    <div class="p-6">
      <div class="flex items-start gap-3">
        <AlertTriangle
          class="mt-0.5 h-6 w-6 flex-shrink-0 text-yellow-600 dark:text-yellow-400"
        />
        <div class="flex-1">
          <h3
            class="mb-2 text-lg font-semibold text-yellow-900 dark:text-yellow-100"
          >
            {status.configured
              ? `The ${name} isn't responding`
              : `The ${name} isn't installed`}
          </h3>
          <p class="mb-4 text-sm text-yellow-800 dark:text-yellow-200/90">
            {status.configured ? notRespondingText : notInstalledText}
          </p>
          <a
            href={docsUrl}
            target="_blank"
            rel="noopener noreferrer"
            class="text-sm font-medium text-yellow-900 underline underline-offset-4 hover:no-underline dark:text-yellow-100"
          >
            {status.configured
              ? `Troubleshoot the ${name}`
              : `How to install the ${name}`}
          </a>
        </div>
      </div>
    </div>
  </Card.Root>
{/if}
