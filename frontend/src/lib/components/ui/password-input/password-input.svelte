<script lang="ts">
  import { Eye, EyeOff } from 'lucide-svelte';
  import type { HTMLInputAttributes } from 'svelte/elements';
  import { Input } from '$lib/components/ui/input';
  import { Button } from '$lib/components/ui/button';
  import { cn, type WithElementRef } from '$lib/utils.js';

  type Props = WithElementRef<Omit<HTMLInputAttributes, 'type' | 'files'>>;

  let {
    ref = $bindable(null),
    value = $bindable(''),
    class: className,
    ...restProps
  }: Props = $props();

  let visible = $state(false);
</script>

<div class="relative">
  <Input
    bind:ref
    bind:value
    type={visible ? 'text' : 'password'}
    class={cn('pr-9', className)}
    {...restProps}
  />
  <Button
    type="button"
    variant="ghost"
    size="icon"
    class="text-muted-foreground hover:text-foreground absolute top-0 right-0"
    onclick={() => (visible = !visible)}
    aria-label={visible ? 'Hide password' : 'Show password'}
  >
    {#if visible}
      <EyeOff class="size-4" />
    {:else}
      <Eye class="size-4" />
    {/if}
  </Button>
</div>
