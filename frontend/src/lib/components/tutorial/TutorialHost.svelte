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
    <div class="fixed inset-0 z-50 flex items-center justify-center">
      <Renderer
        step={current.step}
        index={current.index}
        {total}
        onNext={() => adapter.next()}
        onBack={() => adapter.back()}
        onClose={() => adapter.close()}
      />
    </div>
  {/if}
{/if}
