<script lang="ts">
  import Sidebar from '$lib/components/Sidebar.svelte';
  import SidebarToggle from '$lib/components/SidebarToggle.svelte';
  import ToastContainer from '$lib/components/ToastContainer.svelte';

  let sidebarOpen = $state(false);
  let currentPath = $state(window.location.hash || '#/');

  $effect(() => {
    const handler = () => {
      currentPath = window.location.hash || '#/';
    };
    window.addEventListener('hashchange', handler);
    return () => window.removeEventListener('hashchange', handler);
  });

  // State
  let name = $state('John Doe'); // Placeholder - will be loaded from API
  let originalName = $state('John Doe'); // Track original value
  let nameError = $state('');
  let isSaving = $state(false);
  let toastContainer: any;

  // Validation function
  function validateName(): boolean {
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

  // Clear error when user starts typing
  function handleInput() {
    if (nameError) {
      nameError = '';
    }
  }

  // Save handler
  async function handleSave(event: Event) {
    event.preventDefault();

    // Validate before saving
    if (!validateName()) {
      return;
    }

    isSaving = true;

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

      // Update local state
      originalName = name.trim();
      name = originalName;

      // Show success toast
      toastContainer?.addToast('Profile updated successfully!', 'success');
    } catch (error) {
      console.error('Save error:', error);

      // Show error toast
      toastContainer?.addToast(
        'Failed to update profile. Please try again.',
        'error'
      );
    } finally {
      isSaving = false;
    }
  }
</script>

<SidebarToggle onClick={() => (sidebarOpen = true)} />
<Sidebar isOpen={sidebarOpen} onClose={() => (sidebarOpen = false)} {currentPath} />

<div class="min-h-screen bg-background">
  <div
    class="mx-auto flex min-h-screen max-w-7xl items-center justify-center px-4 py-12 sm:px-6 lg:px-8"
  >
    <div class="w-full max-w-md space-y-8">
      <h1
        class="text-center text-3xl font-bold tracking-tight text-foreground md:text-4xl"
      >
        Profile
      </h1>

      <form onsubmit={handleSave} class="mt-8 space-y-6">
        <!-- Name Input -->
        <div>
          <input
            id="name"
            type="text"
            bind:value={name}
            oninput={handleInput}
            onblur={validateName}
            placeholder="Your Name"
            disabled={isSaving}
            class="block w-full rounded-lg border bg-background px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-transparent focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-50 {nameError
              ? 'border-destructive focus:ring-destructive'
              : 'border-input focus:ring-ring'}"
          />
          {#if nameError}
            <p class="mt-2 text-sm text-destructive">{nameError}</p>
          {/if}
        </div>

        <!-- Save Button -->
        <button
          type="submit"
          disabled={isSaving}
          class="flex w-full justify-center rounded-lg bg-primary px-4 py-3 text-base font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSaving ? 'Saving...' : 'Save'}
        </button>
      </form>
    </div>
  </div>
</div>

<!-- Toast Container -->
<ToastContainer bind:this={toastContainer} position="top-right" />
