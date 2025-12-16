<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { fly, fade } from 'svelte/transition';

  type ToastType = 'success' | 'error' | 'warning' | 'info';

  interface Props {
    message: string;
    type?: ToastType;
    duration?: number;
    onDismiss: () => void;
  }

  let {
    message,
    type = 'info',
    duration = 5000,
    onDismiss,
  }: Props = $props();

  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  // Icon map for each type
  const icons = {
    success: '✓',
    error: '✕',
    warning: '⚠',
    info: 'ℹ',
  };

  // Style classes for each type
  const typeStyles = {
    success: 'border-primary/20 bg-primary/10',
    error: 'border-destructive/20 bg-destructive/10',
    warning: 'border-border bg-accent',
    info: 'border-border bg-muted',
  };

  const iconStyles = {
    success: 'text-primary',
    error: 'text-destructive',
    warning: 'text-accent-foreground',
    info: 'text-foreground',
  };

  const textStyles = {
    success: 'text-primary/90',
    error: 'text-destructive/90',
    warning: 'text-accent-foreground/90',
    info: 'text-muted-foreground',
  };

  onMount(() => {
    if (duration > 0) {
      timeoutId = setTimeout(() => {
        onDismiss();
      }, duration);
    }
  });

  onDestroy(() => {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  });

  function handleClose() {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
    onDismiss();
  }
</script>

<div
  role="alert"
  aria-live={type === 'error' || type === 'warning' ? 'assertive' : 'polite'}
  transition:fly={{ y: -20, duration: 300 }}
  class="flex min-w-[300px] max-w-[500px] items-start gap-3 rounded-lg border px-4 py-3 shadow-lg {typeStyles[
    type
  ]}"
>
  <!-- Icon -->
  <span class="text-xl {iconStyles[type]}">{icons[type]}</span>

  <!-- Message -->
  <div class="flex-1">
    <p class="text-sm {textStyles[type]}">
      {message}
    </p>
  </div>

  <!-- Close Button -->
  <button
    onclick={handleClose}
    aria-label="Dismiss notification"
    class="ml-2 text-sm opacity-70 transition-opacity hover:opacity-100 {iconStyles[type]}"
  >
    ✕
  </button>
</div>
