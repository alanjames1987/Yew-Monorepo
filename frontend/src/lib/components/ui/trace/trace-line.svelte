<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '$lib/utils.js';

  // One row of a Trace: an icon bubble on the rail plus a composable body.
  // The body (children) is where a title/description or a collapsible
  // tool-query detail goes - keeping this primitive agnostic to content.
  type TraceStatus = 'none' | 'running' | 'error' | 'pending';

  let {
    status = 'none',
    icon,
    children,
    class: className,
  }: {
    status?: TraceStatus;
    icon?: Snippet;
    children?: Snippet;
    class?: string;
  } = $props();
</script>

<div
  class={cn(
    'relative flex items-start gap-3 pb-4 last:pb-0',
    status === 'running' && 'animate-pulse',
    status === 'pending' && 'opacity-60',
    className,
  )}
>
  <span
    class={cn(
      'bg-background z-10 mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border [&_svg]:size-3.5',
      status === 'error'
        ? 'border-destructive/40 text-destructive'
        : 'text-muted-foreground',
    )}
  >
    {#if icon}{@render icon()}{/if}
  </span>

  <div class="min-w-0 flex-1 pt-0.5">
    {@render children?.()}
  </div>
</div>
