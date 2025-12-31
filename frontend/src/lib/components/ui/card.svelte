<script lang="ts">
  import { cn } from '$lib/utils';

  let className: string | undefined = undefined;
  export { className as class };
</script>

<div
  class={cn(
    'border-border bg-card text-card-foreground rounded-xl border shadow',
    className,
  )}
  {...$$restProps}
>
  <slot />
</div>
