<!--
  Warns on the agent config page when the agent add-on isn't installed or
  isn't answering, and links to its setup guide. Renders nothing while
  loading, when the agent is fine, or if the status check itself fails (so a
  backend hiccup never shows a false warning).
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { AlertTriangle } from 'lucide-svelte';

  import * as Card from '$lib/components/ui/card';
  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';

  const SETUP_GUIDE_URL =
    'https://docs.yewsearch.com/docs/homelab/add-ons/agent';

  interface AgentServiceStatus {
    configured: boolean;
    reachable: boolean;
  }

  let status = $state<AgentServiceStatus | null>(null);

  onMount(async () => {
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/agent-config/service-status`,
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
              ? "The agent isn't responding"
              : "The agent isn't installed"}
          </h3>
          <p class="mb-4 text-sm text-yellow-800 dark:text-yellow-200/90">
            {#if status.configured}
              Yew is set up to use the agent, but the agent container isn't
              answering. Agent answers will fail until it's running again.
            {:else}
              The agent is an add-on that runs in its own container. You can
              save agent configs, but searches can't use them until the agent is
              installed.
            {/if}
          </p>
          <a
            href={SETUP_GUIDE_URL}
            target="_blank"
            rel="noopener noreferrer"
            class="text-sm font-medium text-yellow-900 underline underline-offset-4 hover:no-underline dark:text-yellow-100"
          >
            {status.configured
              ? 'Troubleshoot the agent'
              : 'How to install the agent'}
          </a>
        </div>
      </div>
    </div>
  </Card.Root>
{/if}
