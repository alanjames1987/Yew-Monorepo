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
  class="border-border bg-card fixed top-4 left-4 z-40 flex h-12 w-12 items-center justify-center rounded-full border shadow-md transition-all hover:scale-105 hover:shadow-lg"
>
  <Menu class="text-foreground h-6 w-6" />
</button>
