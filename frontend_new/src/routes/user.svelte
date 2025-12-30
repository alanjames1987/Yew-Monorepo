<script lang="ts">
  import { Input } from '$lib/components/ui/input';
  import { Button } from '$lib/components/ui/button';

  import Sidebar from '$lib/components/Sidebar.svelte';
  import SidebarToggle from '$lib/components/SidebarToggle.svelte';
  import ToastContainer from '$lib/components/ToastContainer.svelte';

  // State

  let name = $state(''); // TODO: load the name from the API
  let nameError = $state('');
  let isSubmitting = $state(false);

  // UI elements

  let isSidebarOpen = $state(false);
  let toastContainer: any;

  // handlers

  function handleValidateName(): boolean {
    const trimmedName = name.trim();

    if (!trimmedName) {
      nameError = 'Name is required';
      return false;
    }

    if (trimmedName.length > 100) {
      nameError = 'Name must be 100 characters or less';
      return false;
    }

    nameError = '';

    return true;
  }

  async function handleSave(event: Event) {
    event.preventDefault();

    if (!handleValidateName()) {
      return;
    }

    isSubmitting = true;

    try {
      // TODO: Replace with actual API endpoint
      // const response = await fetch('/api/user/profile', {
      //   method: 'PATCH',
      //   headers: {
      //     'Content-Type': 'application/json',
      //     // Cookie will be sent automatically
      //   },
      //   body: JSON.stringify({ name: name.trim() })
      // });
      //
      // if (!response.ok) {
      //   throw new Error('Failed to update profile');
      // }
      //
      // const data = await response.json();
      // originalName = data.user.name;

      // Simulate API call for now
      await new Promise((resolve) => setTimeout(resolve, 1000));

      // Show success toast
      toastContainer?.addToast('Profile updated successfully!', 'success');
    } catch (error) {
      console.error('Save error:', error);

      // Show error toast
      toastContainer?.addToast(
        'Failed to update profile. Please try again.',
        'error',
      );
    } finally {
      isSubmitting = false;
    }
  }
</script>

<SidebarToggle onClick={() => (isSidebarOpen = true)} />
<Sidebar isOpen={isSidebarOpen} onClose={() => (isSidebarOpen = false)} />

<!-- Toast Container -->
<ToastContainer bind:this={toastContainer} position="top-right" />

<div class="bg-background min-h-screen">
  <div
    class="mx-auto flex min-h-screen max-w-7xl items-center justify-center px-4 py-12 sm:px-6 lg:px-8"
  >
    <div class="w-full max-w-md space-y-8">
      <h1
        class="text-foreground text-center text-3xl font-bold tracking-tight md:text-4xl"
      >
        User
      </h1>

      <form onsubmit={handleSave} class="mt-8 space-y-6">
        <!-- Name Input -->
        <div class="space-y-2">
          <Input
            id="name"
            type="text"
            bind:value={name}
            onblur={handleValidateName}
            placeholder="Your Name"
            disabled={isSubmitting}
            class="bg-background text-foreground placeholder:text-muted-foreground block w-full rounded-lg border px-4 py-3 focus:border-transparent focus:ring-2 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 {nameError
              ? 'border-destructive focus:ring-destructive'
              : 'border-input focus:ring-ring'}"
          />
          {#if nameError}
            <p class="text-destructive mt-2 text-sm">{nameError}</p>
          {/if}
        </div>

        <!-- Save Button -->
        <Button type="submit" disabled={isSubmitting} class="w-full">
          {isSubmitting ? 'Saving...' : 'Save'}
        </Button>
      </form>
    </div>
  </div>
</div>
