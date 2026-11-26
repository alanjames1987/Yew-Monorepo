<!--
  The yellow "something this needs isn't set up" card, with a link to its
  guide. Purely presentational: AddOnWarning fills it from a status
  endpoint (the agent), and IntegrationAvailabilityNotice from an
  integration's reported availability.
-->
<script lang="ts">
  import { AlertTriangle } from 'lucide-svelte';

  import * as Card from '$lib/components/ui/card';

  interface Props {
    title: string;
    message?: string;
    href?: string;
    linkText?: string;
  }

  let { title, message, href, linkText = 'Setup guide' }: Props = $props();
</script>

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
          {title}
        </h3>
        {#if message}
          <p class="mb-4 text-sm text-yellow-800 dark:text-yellow-200/90">
            {message}
          </p>
        {/if}
        {#if href}
          <a
            {href}
            target="_blank"
            rel="noopener noreferrer"
            class="text-sm font-medium text-yellow-900 underline underline-offset-4 hover:no-underline dark:text-yellow-100"
          >
            {linkText}
          </a>
        {/if}
      </div>
    </div>
  </div>
</Card.Root>
