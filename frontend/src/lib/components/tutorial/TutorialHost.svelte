<script lang="ts">
  import { getTutorialAdapter } from '$lib/tutorial/tutorial.svelte';

  const adapter = getTutorialAdapter();

  const current = $derived(adapter.current);
  const Renderer = $derived(adapter.renderer);
  const total = $derived(current?.tutorial.steps.length ?? 0);
  const hasAnchor = $derived(current?.step.element !== undefined);

  function registerFloating(node: HTMLElement) {
    adapter.registerFloatingElement(node);
    return {
      destroy() {
        adapter.registerFloatingElement(null);
      },
    };
  }
</script>

{#if current && adapter.isReady}
  {#if adapter.blocking}
    <div class="bg-background/60 fixed inset-0 z-40"></div>
  {/if}

  {#if hasAnchor}
    <div
      use:registerFloating
      class="fixed z-50"
      style={`left: ${adapter.position.x}px; top: ${adapter.position.y}px;`}
    >
      <Renderer
        step={current.step}
        index={current.index}
        {total}
        onNext={() => adapter.next()}
        onBack={() => adapter.back()}
        onClose={() => adapter.close()}
      />
    </div>
  {:else}
    <!-- This wrapper only centers the card - it must not itself intercept
         clicks across the whole viewport, or a non-blocking tutorial
         couldn't be clicked through outside the card. The backdrop above
         already handles blocking when adapter.blocking is true. -->
    <div class="pointer-events-none fixed inset-0 z-50 flex items-center justify-center">
      <div class="pointer-events-auto">
        <Renderer
          step={current.step}
          index={current.index}
          {total}
          onNext={() => adapter.next()}
          onBack={() => adapter.back()}
          onClose={() => adapter.close()}
        />
      </div>
    </div>
  {/if}
{/if}
