<script lang="ts">
  import StuckLink from '$lib/components/StuckLink.svelte';
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';
  import { push } from 'svelte-spa-router';

  import { Input } from '$lib/components/ui/input';
  import { PasswordInput } from '$lib/components/ui/password-input';
  import { Button } from '$lib/components/ui/button';
  import { Toaster } from '$lib/components/ui/sonner';

  import { config } from '$lib/config';
  import { authStore } from '$lib/stores/auth';
  import { readSignUpStatus } from '$lib/sign-up';

  // Where to go after logging in: an invitation link sends people here to
  // log in and come back to accept it. Only an address inside the app.
  function nextRoute(): string {
    const query = window.location.hash.split('?')[1] ?? '';
    const next = new URLSearchParams(query).get('next');
    return next && next.startsWith('/') && !next.startsWith('//')
      ? next
      : '/search';
  }

  // Email validation regex
  // TODO: replace this with a more reliable system
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  // State

  let email = $state('');
  let password = $state('');
  let emailError = $state('');
  let passwordError = $state('');
  let isSubmitting = $state(false);
  let canSignUp = $state(false);

  onMount(async () => {
    const status = await readSignUpStatus();
    // A new install: the first account is made by signing up
    if (status?.firstRun) {
      push('/sign-up');
      return;
    }
    canSignUp = status?.canSignUp ?? false;
  });

  // handlers

  function handleValidateEmail(): boolean {
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      emailError = 'Email is required';
      return false;
    }

    if (!emailRegex.test(trimmedEmail)) {
      emailError = 'Please enter a valid email address';
      return false;
    }

    emailError = '';

    return true;
  }

  function handleValidatePassword(): boolean {
    if (!password) {
      passwordError = 'Password is required';
      return false;
    }

    passwordError = '';

    return true;
  }

  async function handleSubmit(event: Event) {
    event.preventDefault();

    // Validate form before submission
    if (!handleValidateEmail() || !handleValidatePassword()) {
      return;
    }

    isSubmitting = true;

    try {
      const response = await fetch(config.BACKEND_URL + '/v1/user-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
        credentials: 'include',
      });

      if (response.ok) {
        // Fetch user data and update auth store
        const userResponse = await fetch(config.BACKEND_URL + '/v1/user/me', {
          method: 'GET',
          credentials: 'include',
        });

        if (userResponse.ok) {
          const userData = await userResponse.json();
          authStore.setAuthenticated(userData.result);
        }

        toast('Login successful. Redirecting.');
        push(nextRoute());
      } else {
        // Handle error response
        const error = await response.json();
        console.error('Login failed:', error);
        toast('Login failed');
      }
    } catch (error) {
      toast('Login failed');
    } finally {
      isSubmitting = false;
    }
  }
</script>

<Toaster />

<div class="bg-background min-h-screen">
  <div
    class="mx-auto flex min-h-screen max-w-7xl items-center justify-center px-4 py-12 sm:px-6 lg:px-8"
  >
    <div class="w-full max-w-md space-y-8">
      <h1
        class="text-foreground text-center text-3xl font-bold tracking-tight md:text-4xl"
      >
        Log In
      </h1>

      <form onsubmit={handleSubmit} class="mt-8 space-y-6">
        <!-- Email Input -->
        <div class="space-y-2">
          <Input
            id="email"
            type="email"
            bind:value={email}
            onblur={handleValidateEmail}
            placeholder="Email"
            disabled={isSubmitting}
            aria-invalid={emailError ? 'true' : 'false'}
          />
          {#if emailError}
            <p class="text-destructive text-sm">{emailError}</p>
          {/if}
        </div>

        <!-- Password Input -->
        <div class="space-y-2">
          <PasswordInput
            id="password"
            bind:value={password}
            onblur={handleValidatePassword}
            placeholder="Password"
            disabled={isSubmitting}
            aria-invalid={passwordError ? 'true' : 'false'}
          />
          {#if passwordError}
            <p class="text-destructive text-sm">{passwordError}</p>
          {/if}
        </div>

        <!-- Submit Button -->
        <Button type="submit" disabled={isSubmitting} class="w-full">
          {isSubmitting ? 'Logging In...' : 'Log In'}
        </Button>
      </form>

      {#if canSignUp}
        <p class="text-muted-foreground text-center text-sm">
          New here?
          <a class="text-foreground underline" href="/#/sign-up">Sign up</a>
        </p>
      {/if}

      <div class="mt-6 flex justify-center">
        <StuckLink />
      </div>
    </div>
  </div>
</div>
