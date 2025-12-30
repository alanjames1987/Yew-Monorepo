<script lang="ts">
  import { fly, fade } from 'svelte/transition';
  import { Home, Search, User, Palette, Layers, Puzzle } from 'lucide-svelte';
  import { themeStore, type Theme } from '$lib/stores/theme';

  interface Props {
    isOpen: boolean;
    onClose: () => void;
    currentPath?: string;
  }

  let { isOpen, onClose, currentPath = '' }: Props = $props();

  // Navigation links (consistent across pages)
  const navLinks = [
    { href: '/#/', label: 'Home', icon: Home },
    { href: '/#/search', label: 'Search', icon: Search },
    { href: '/#/user-integration', label: 'Integrations', icon: Puzzle },
    { href: '/#/user', label: 'Profile', icon: User },
    { href: '/#/elements', label: 'Elements', icon: Layers },
  ];

  // Use shared theme store
  const toggleTheme = () => {
    const next: Theme = $themeStore === 'dark' ? 'light' : 'dark';
    themeStore.setTheme(next);
  };

  // Handle escape key
  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && isOpen) {
      onClose();
    }
  }

  // Check if link is active
  function isActive(linkPath: string): boolean {
    return currentPath === linkPath || window.location.hash === linkPath;
  }

  // Handle link click
  function handleLinkClick() {
    onClose();
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if isOpen}
  <!-- Backdrop -->
  <div
    transition:fade={{ duration: 250 }}
    class="fixed inset-0 z-40 bg-black/50"
    onclick={onClose}
    role="presentation"
  ></div>

  <!-- Sidebar Panel -->
  <aside
    transition:fly={{ x: -320, duration: 300 }}
    class="border-border bg-background fixed top-0 left-0 z-50 flex h-screen w-80 flex-col border-r shadow-2xl"
    role="navigation"
    aria-label="Main navigation"
  >
    <!-- Close Button -->
    <button
      onclick={onClose}
      aria-label="Close navigation menu"
      class="text-muted-foreground hover:bg-accent hover:text-foreground absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-md text-2xl transition-colors"
    >
      ×
    </button>

    <!-- Navigation Section -->
    <nav class="mt-16 flex-1 overflow-y-auto p-6">
      <ul class="space-y-2">
        {#each navLinks as link}
          <li>
            <a
              href={link.href}
              onclick={handleLinkClick}
              class="text-foreground hover:bg-accent hover:text-accent-foreground flex items-center gap-3 rounded-md px-4 py-3 transition-colors {isActive(
                link.href,
              )
                ? 'border-primary bg-primary/10 text-primary border-l-4'
                : ''}"
            >
              <link.icon class="h-5 w-5" />
              <span>{link.label}</span>
            </a>
          </li>
        {/each}
      </ul>
    </nav>

    <!-- User Section (Bottom) -->
    <div class="border-border bg-muted/50 border-t p-4">
      <!-- Profile Link -->
      <a
        href="/#/user"
        onclick={handleLinkClick}
        class="text-foreground hover:bg-accent hover:text-accent-foreground mb-3 flex items-center gap-3 rounded-md px-4 py-2 transition-colors"
      >
        <User class="h-5 w-5" />
        <span>Profile</span>
      </a>

      <!-- Theme Toggle -->
      <button
        onclick={toggleTheme}
        class="text-foreground hover:bg-accent hover:text-accent-foreground flex w-full items-center gap-3 rounded-md px-4 py-2 transition-colors"
      >
        <span class="text-xl">{$themeStore === 'dark' ? '🌙' : '☀️'}</span>
        <span>{$themeStore === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
      </button>
    </div>
  </aside>
{/if}
