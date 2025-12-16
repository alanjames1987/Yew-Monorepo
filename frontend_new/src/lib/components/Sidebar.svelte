<script lang="ts">
  import { fly, fade } from 'svelte/transition';
  import { Home, Search, User, Palette } from 'lucide-svelte';

  interface Props {
    isOpen: boolean;
    onClose: () => void;
    currentPath?: string;
  }

  let { isOpen, onClose, currentPath = '' }: Props = $props();

  // Navigation links
  const navLinks = [
    { href: '/#/page1', label: 'Page 1', icon: Home },
    { href: '/#/search', label: 'Search', icon: Search },
    { href: '/#/user', label: 'Profile', icon: User },
    { href: '/#/elements', label: 'Elements', icon: Palette },
  ];

  // Theme state
  let theme = $state<'light' | 'dark'>('light');

  // Toggle theme
  function toggleTheme() {
    theme = theme === 'light' ? 'dark' : 'light';
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('theme', theme);
  }

  // Load theme on mount
  $effect(() => {
    const saved = localStorage.getItem('theme') as 'light' | 'dark' | null;
    if (saved) {
      theme = saved;
      document.documentElement.classList.toggle('dark', theme === 'dark');
    }
  });

  // Handle escape key
  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && isOpen) {
      onClose();
    }
  }

  // Check if link is active
  function isActive(linkPath: string): boolean {
    return window.location.hash === linkPath || currentPath === linkPath;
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
    transition:fly={{ x: 320, duration: 300 }}
    class="fixed right-0 top-0 z-50 flex h-screen w-80 flex-col border-l border-border bg-background shadow-2xl"
    role="navigation"
    aria-label="Main navigation"
  >
    <!-- Close Button -->
    <button
      onclick={onClose}
      aria-label="Close navigation menu"
      class="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-md text-2xl text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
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
              class="flex items-center gap-3 rounded-md px-4 py-3 text-foreground transition-colors hover:bg-accent hover:text-accent-foreground {isActive(
                link.href
              )
                ? 'border-l-4 border-primary bg-primary/10 text-primary'
                : ''}"
            >
              <svelte:component this={link.icon} class="h-5 w-5" />
              <span>{link.label}</span>
            </a>
          </li>
        {/each}
      </ul>
    </nav>

    <!-- User Section (Bottom) -->
    <div class="border-t border-border bg-muted/50 p-4">
      <!-- Profile Link -->
      <a
        href="/#/user"
        onclick={handleLinkClick}
        class="mb-3 flex items-center gap-3 rounded-md px-4 py-2 text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
      >
        <User class="h-5 w-5" />
        <span>Profile</span>
      </a>

      <!-- Theme Toggle -->
      <button
        onclick={toggleTheme}
        class="flex w-full items-center gap-3 rounded-md px-4 py-2 text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
      >
        <span class="text-xl">{theme === 'dark' ? '🌙' : '☀️'}</span>
        <span>{theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
      </button>
    </div>
  </aside>
{/if}
