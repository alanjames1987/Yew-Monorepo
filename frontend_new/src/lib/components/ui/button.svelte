<script lang="ts">
  import { cn } from '$lib/utils';

  let className: string | undefined = undefined;
  export { className as class };
</script>

<button
  class={cn(
    'inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow transition-colors hover:bg-blue-700 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50',
    className,
  )}
  {...$$restProps}
>
  <slot />
</button>
