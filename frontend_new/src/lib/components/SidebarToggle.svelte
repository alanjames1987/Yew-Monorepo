<script lang="ts">
  import { Menu } from 'lucide-svelte';

  interface Props {
    onClick: () => void;
  }

  let { onClick }: Props = $props();
</script>

<button
  onclick={onClick}
  aria-label="Open navigation menu"
  class="fixed left-4 top-4 z-40 flex h-12 w-12 items-center justify-center rounded-full border border-border bg-card shadow-md transition-all hover:scale-105 hover:shadow-lg"
>
  <Menu class="h-6 w-6 text-foreground" />
</button>
