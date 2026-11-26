<script lang="ts">
  import StuckLink from '$lib/components/StuckLink.svelte';
  import { onMount } from 'svelte';
  import { push } from 'svelte-spa-router';
  import { toast } from 'svelte-sonner';

  import { Input } from '$lib/components/ui/input';
  import { PasswordInput } from '$lib/components/ui/password-input';
  import { Button } from '$lib/components/ui/button';
  import { Toaster } from '$lib/components/ui/sonner';

  import { config } from '$lib/config';

  interface BootstrapStatus {
    deploymentMode: string;
    canCreateFirstUser: boolean;
  }

  function parseBootstrapStatus(data: any): BootstrapStatus | null {
    const payload = data?.result ?? data;

    if (
      typeof payload?.deploymentMode === 'string' &&
      typeof payload?.canCreateFirstUser === 'boolean'
    ) {
      return {
        deploymentMode: payload.deploymentMode,
        canCreateFirstUser: payload.canCreateFirstUser,
      };
    }

    return null;
  }

  export async function getBootstrapStatus(): Promise<BootstrapStatus | null> {
    try {
      const response = await fetch(
        config.BACKEND_URL + '/v1/user/bootstrap-status',
        {
          method: 'GET',
          credentials: 'include',
        },
      );

      if (!response.ok) {
        return null;
      }

      const data = await response.json();
      return parseBootstrapStatus(data);
    } catch {
      return null;
    }
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  let name = $state('');
  let email = $state('');
  let password = $state('');
  let confirmPassword = $state('');

  let nameError = $state('');
  let emailError = $state('');
  let passwordError = $state('');
  let confirmPasswordError = $state('');
  let formError = $state('');

  let isSubmitting = $state(false);

  onMount(async () => {
    const status = await getBootstrapStatus();

    if (!status) {
      return;
    }

    if (status.deploymentMode !== 'homelab' || !status.canCreateFirstUser) {
      toast('Initial setup is already complete. Please log in.');
      push('/login');
    }
  });

  function handleValidateName(): boolean {
    nameError = '';
    return true;
  }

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

    if (password.length < 8) {
      passwordError = 'Password must be at least 8 characters';
      return false;
    }

    passwordError = '';
    return true;
  }

  function handleValidateConfirmPassword(): boolean {
    if (!confirmPassword) {
      confirmPasswordError = 'Please confirm your password';
      return false;
    }

    if (confirmPassword !== password) {
      confirmPasswordError = 'Passwords do not match';
      return false;
    }

    confirmPasswordError = '';
    return true;
  }

  async function handleSubmit(event: Event) {
    event.preventDefault();

    formError = '';

    const isNameValid = handleValidateName();
    const isEmailValid = handleValidateEmail();
    const isPasswordValid = handleValidatePassword();
    const isConfirmPasswordValid = handleValidateConfirmPassword();

    if (
      !isNameValid ||
      !isEmailValid ||
      !isPasswordValid ||
      !isConfirmPasswordValid
    ) {
      return;
    }

    isSubmitting = true;

    try {
      const response = await fetch(config.BACKEND_URL + '/v1/user/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password: password,
        }),
      });

      if (response.ok) {
        toast('User created. Please log in.');
        push('/login');
        return;
      }

      const errorData = await response.json().catch(() => ({}));

      if (
        response.status === 409 &&
        (errorData?.code === 'FIRST_USER_ALREADY_CREATED' ||
          errorData?.message === 'First user has already been created')
      ) {
        toast('Initial setup is already complete. Please log in.');
        push('/login');
        return;
      }

      if (response.status === 400 && Array.isArray(errorData?.message)) {
        const messages = errorData.message as string[];
        formError = messages.join(', ');
        return;
      }

      formError = 'Failed to create first user. Please try again.';
    } catch {
      formError = 'Failed to create first user. Please try again.';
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
        Create Your First User
      </h1>

      <p class="text-muted-foreground text-center text-sm">
        This is only available during initial setup.
      </p>

      <form onsubmit={handleSubmit} class="mt-8 space-y-4">
        <div class="space-y-2">
          <Input
            id="name"
            type="text"
            bind:value={name}
            onblur={handleValidateName}
            placeholder="Name (optional)"
            disabled={isSubmitting}
            aria-invalid={nameError ? 'true' : 'false'}
          />
          {#if nameError}
            <p class="text-destructive text-sm">{nameError}</p>
          {/if}
        </div>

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

        <div class="space-y-2">
          <PasswordInput
            id="confirm-password"
            bind:value={confirmPassword}
            onblur={handleValidateConfirmPassword}
            placeholder="Confirm Password"
            disabled={isSubmitting}
            aria-invalid={confirmPasswordError ? 'true' : 'false'}
          />
          {#if confirmPasswordError}
            <p class="text-destructive text-sm">{confirmPasswordError}</p>
          {/if}
        </div>

        {#if formError}
          <p class="text-destructive text-sm">{formError}</p>
        {/if}

        <Button type="submit" disabled={isSubmitting} class="w-full">
          {isSubmitting ? 'Creating User...' : 'Create First User'}
        </Button>
      </form>

      <div class="mt-6 flex justify-center">
        <StuckLink />
      </div>
    </div>
  </div>
</div>
