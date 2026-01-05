<script lang="ts">
  import { onMount } from 'svelte';

  import { toast } from 'svelte-sonner';

  import { Input } from '$lib/components/ui/input';
  import { Button } from '$lib/components/ui/button';
  import { Toaster } from '$lib/components/ui/sonner';
  import { SidebarTrigger } from '$lib/components/ui/sidebar';

  import { config } from '$lib/config';

  // State

  let name = $state(''); // loaded from API on mount
  let nameError = $state('');
  let isSubmitting = $state(false);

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
      // Replace with real API when ready
      // const response = await fetch(config.BACKEND_URL + '/v1/user/me', {
      //   method: 'PATCH',
      //   headers: { 'Content-Type': 'application/json' },
      //   credentials: 'include',
      //   body: JSON.stringify({ name: name.trim() })
      // });

      // if (!response.ok) {
      //   throw new Error('Failed to update profile');
      // }

      // const data = await response.json();
      // name = data.result.name;

      await new Promise((resolve) => setTimeout(resolve, 1000));

      toast('Profile updated successfully!');
    } catch (error) {
      toast('Failed to update profile. Please try again.');
    } finally {
      isSubmitting = false;
    }
  }

  onMount(async () => {
    try {
      const response = await fetch(config.BACKEND_URL + '/v1/user/me', {
        method: 'GET',
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error('Request failed');
      }

      const data = await response.json();

      name = data.result.name;
    } catch (error) {
      toast('Unable to load user profile.');
    } finally {
    }
  });
</script>

<Toaster />

<div class="bg-background min-h-screen">
  <div class="p-4">
    <SidebarTrigger />
  </div>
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
