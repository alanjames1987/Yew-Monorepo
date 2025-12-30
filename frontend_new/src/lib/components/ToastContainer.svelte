<script lang="ts">
  import Toast from './Toast.svelte';

  type ToastType = 'success' | 'error' | 'warning' | 'info';
  type ToastPosition =
    | 'top-left'
    | 'top'
    | 'top-right'
    | 'bottom-left'
    | 'bottom'
    | 'bottom-right';

  interface ToastItem {
    id: string;
    message: string;
    type: ToastType;
    duration: number;
  }

  interface Props {
    position?: ToastPosition;
  }

  let { position = 'top-right' }: Props = $props();

  let toasts = $state<ToastItem[]>([]);

  // Position styles map
  const positionStyles: Record<ToastPosition, string> = {
    'top-left': 'top-4 left-4',
    top: 'top-4 left-1/2 -translate-x-1/2',
    'top-right': 'top-4 right-4',
    'bottom-left': 'bottom-4 left-4',
    bottom: 'bottom-4 left-1/2 -translate-x-1/2',
    'bottom-right': 'bottom-4 right-4',
  };

  // Determine if position is at bottom (for reverse stacking)
  const isBottomPosition = (pos: ToastPosition): boolean => {
    return pos.startsWith('bottom-');
  };

  // Public method to add a toast
  export function addToast(
    message: string,
    type: ToastType = 'info',
    duration: number = 5000,
  ): string {
    const id = crypto.randomUUID();
    const newToast: ToastItem = { id, message, type, duration };

    if (isBottomPosition(position)) {
      // For bottom positions, add to beginning (so newest appears at bottom)
      toasts = [newToast, ...toasts];
    } else {
      // For top positions, add to end (so newest appears at top)
      toasts = [...toasts, newToast];
    }

    return id;
  }

  // Public method to remove a toast
  export function removeToast(id: string): void {
    toasts = toasts.filter((toast) => toast.id !== id);
  }

  // Handle toast dismissal
  function handleDismiss(id: string) {
    removeToast(id);
  }
</script>

<div class="pointer-events-none fixed z-50 {positionStyles[position]}">
  <div
    class="pointer-events-auto flex flex-col gap-3 {isBottomPosition(position)
      ? 'flex-col-reverse'
      : ''}"
  >
    {#each toasts as toast (toast.id)}
      <Toast
        message={toast.message}
        type={toast.type}
        duration={toast.duration}
        onDismiss={() => handleDismiss(toast.id)}
      />
    {/each}
  </div>
</div>
