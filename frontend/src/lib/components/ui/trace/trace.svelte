<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '$lib/utils.js';

  // Container for a vertical agent trace (reasoning, tool calls, sources).
  // Draws one continuous rail behind the rows; each TraceLine's icon bubble
  // sits on top (bg-background + z-10) so the rail reads as connected dots.
  let {
    class: className,
    children,
  }: { class?: string; children?: Snippet } = $props();
</script>

<div class={cn('relative flex flex-col', className)}>
  <div
    aria-hidden="true"
    class="bg-border absolute top-3 bottom-3 left-3 w-px"
  ></div>
  {@render children?.()}
</div>
