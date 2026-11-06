<script lang="ts">
  import { Button } from '$lib/components/ui/button';
  import { X } from 'lucide-svelte';
  import type { TutorialStepRendererProps } from '$lib/tutorial/core';

  let { step, index, total, onNext, onBack, onClose }: TutorialStepRendererProps =
    $props();
</script>

<div
  class="bg-popover text-popover-foreground border-border w-80 rounded-lg border p-4 shadow-lg"
>
  <div class="flex items-start justify-between gap-2">
    <h3 class="text-sm font-semibold">{step.title}</h3>
    <Button
      size="icon"
      variant="ghost"
      class="h-6 w-6 -mt-1 -mr-1"
      onclick={onClose}
      aria-label="Close"
    >
      <X class="h-3.5 w-3.5" />
    </Button>
  </div>

  {#if step.description}
    <p class="text-muted-foreground mt-2 text-sm leading-relaxed">
      {step.description}
    </p>
  {/if}

  <div class="mt-4 flex items-center justify-between">
    <span class="text-muted-foreground text-xs">{index + 1} / {total}</span>
    <div class="flex gap-2">
      {#if index > 0}
        <Button size="sm" variant="outline" onclick={onBack}>Back</Button>
      {/if}
      <Button size="sm" onclick={onNext}>
        {index + 1 === total ? 'Done' : 'Next'}
      </Button>
    </div>
  </div>
</div>
