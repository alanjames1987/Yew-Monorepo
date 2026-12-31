<!--
  Light/dark switch. With no saved choice the page follows the system
  setting (and keeps following it if it changes); clicking saves the
  opposite of what's showing. app.html applies the same rule before first
  paint, so this only takes over once the page is interactive.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { Moon, Sun } from 'lucide-svelte';

  const STORAGE_KEY = 'canknowpy-theme-preference';

  let dark = $state(false);

  function apply(isDark: boolean) {
    dark = isDark;
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
  }

  function saved(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  }

  function toggle() {
    const next = !dark;
    apply(next);
    try {
      localStorage.setItem(STORAGE_KEY, next ? 'dark' : 'light');
    } catch {
      // Private mode etc. - the switch still works for this visit.
    }
  }

  onMount(() => {
    dark = document.documentElement.classList.contains('dark');
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const followSystem = (event: MediaQueryListEvent) => {
      if (!saved()) apply(event.matches);
    };
    media.addEventListener('change', followSystem);
    return () => media.removeEventListener('change', followSystem);
  });
</script>

<button
  type="button"
  onclick={toggle}
  class="text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring rounded-md p-2 focus-visible:ring-2 focus-visible:outline-none"
  aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
  title={dark ? 'Light mode' : 'Dark mode'}
>
  {#if dark}
    <Sun class="h-5 w-5" />
  {:else}
    <Moon class="h-5 w-5" />
  {/if}
</button>
