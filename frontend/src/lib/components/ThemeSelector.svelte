<script lang="ts">
  import { Moon, Sun, Monitor } from 'lucide-svelte';

  import { themeStore, type Theme } from '$lib/stores/theme';

  type Position =
    | 'top'
    | 'bottom'
    | 'left'
    | 'right'
    | 'topRight'
    | 'topLeft'
    | 'bottomRight'
    | 'bottomLeft';

  interface Props {
    position?: Position;
    onChange?: (theme: Theme) => void;
  }

  let { position = 'bottom', onChange }: Props = $props();

  let isPopoutOpen = $state(false);
  let buttonRef: HTMLElement | null = null;

  const themeOptions: {
    value: Theme;
    label: string;
    Icon: typeof Sun;
  }[] = [
    { value: 'light', label: 'Light', Icon: Sun },
    { value: 'dark', label: 'Dark', Icon: Moon },
    { value: 'system', label: 'System', Icon: Monitor },
  ];

  const popoutBase =
    'absolute z-10 bg-popover text-popover-foreground border border-border rounded-lg shadow-lg p-2 min-w-[140px]';

  const popoutPositionClasses: Record<Position, string> = {
    bottom: 'top-full mt-2 left-1/2 -translate-x-1/2',
    top: 'bottom-full mb-2 left-1/2 -translate-x-1/2',
    left: 'right-full mr-2 top-1/2 -translate-y-1/2',
    right: 'left-full ml-2 top-1/2 -translate-y-1/2',
    bottomRight: 'top-full mt-2 right-0',
    bottomLeft: 'top-full mt-2 left-0',
    topRight: 'bottom-full mb-2 right-0',
    topLeft: 'bottom-full mb-2 left-0',
  };

  const selectTheme = (theme: Theme) => {
    themeStore.setTheme(theme);
    isPopoutOpen = false;
  };

  $effect(() => {
    if (!isPopoutOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (buttonRef && !buttonRef.contains(e.target as Node)) {
        isPopoutOpen = false;
      }
    };

    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  });

  $effect(() => {
    const unsubscribe = themeStore.subscribe((theme) => {
      onChange?.(theme);
    });
    return unsubscribe;
  });
</script>

<div class="relative inline-block">
  <button
    bind:this={buttonRef}
    onclick={() => (isPopoutOpen = !isPopoutOpen)}
    aria-label="Change theme"
    aria-haspopup="menu"
    aria-expanded={isPopoutOpen}
    class="border-border bg-background text-foreground hover:bg-accent flex h-10 w-10 items-center justify-center rounded-full border"
  >
    {#if $themeStore === 'light'}
      <Sun size={18} aria-hidden="true" />
    {:else if $themeStore === 'dark'}
      <Moon size={18} aria-hidden="true" />
    {:else}
      <Monitor size={18} aria-hidden="true" />
    {/if}
  </button>

  {#if isPopoutOpen}
    <div class={`${popoutBase} ${popoutPositionClasses[position]}`}>
      {#each themeOptions as { value, label, Icon }}
        <button
          onclick={() => selectTheme(value)}
          class="hover:bg-accent hover:text-accent-foreground flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm
            {$themeStore === value ? 'bg-primary text-primary-foreground' : ''}"
        >
          <Icon size={16} aria-hidden="true" />
          <span>{label}</span>
        </button>
      {/each}
    </div>
  {/if}
</div>
