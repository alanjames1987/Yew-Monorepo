<script lang="ts">
  import { Button } from '$lib/components/ui/button';
  import type { TutorialStepRendererProps } from '$lib/tutorial/core';

  // Same props contract as the default renderer - this is the whole
  // point of the per-step `component` override: a different look, the
  // same engine driving it.
  let { step, onNext, onClose }: TutorialStepRendererProps = $props();
</script>

<div
  class="bg-popover text-popover-foreground border-border w-96 rounded-lg border p-6 text-center shadow-lg"
>
  <h2 class="text-lg font-semibold">{step.title}</h2>
  {#if step.description}
    <p class="text-muted-foreground mt-2 text-sm leading-relaxed">
      {step.description}
    </p>
  {/if}

  <div class="mt-5 flex justify-center gap-2">
    <Button variant="outline" onclick={onClose}>Skip for Now</Button>
    <Button onclick={onNext}>Let's go</Button>
  </div>
</div>
