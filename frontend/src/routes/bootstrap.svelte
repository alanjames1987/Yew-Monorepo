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
  import { authStore } from '$lib/stores/auth';

  interface BootstrapStatus {
    deploymentMode: string;
    canCreateFirstUser: boolean;
  }

  // Accepts the endpoint's body with or without the { result } wrapper
  function parseBootstrapStatus(data: unknown): BootstrapStatus | null {
    const body = data as { result?: unknown } | null;
    const payload = (body?.result ?? body) as Partial<BootstrapStatus> | null;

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

  // First run is two steps: the first account, then the organization it
  // owns. Creating the account logs it in, which naming the organization
  // needs (POST /v1/organization/bootstrap is guarded).
  async function getCanCreateFirstOrganization(): Promise<boolean | null> {
    try {
      const response = await fetch(
        config.BACKEND_URL + '/v1/organization/bootstrap-status',
        {
          method: 'GET',
          credentials: 'include',
        },
      );

      if (!response.ok) {
        return null;
      }

      const data = await response.json();
      const value = data?.result?.canCreateFirstOrganization;
      return typeof value === 'boolean' ? value : null;
    } catch {
      return null;
    }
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

  let step = $state<'organization' | 'user'>('user');

  let organizationName = $state('');
  let organizationNameError = $state('');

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

    if (status.deploymentMode !== 'homelab') {
      push('/login');
      return;
    }

    if (status.canCreateFirstUser) {
      step = 'user';
      return;
    }

    // The account exists. If the organization doesn't, setup stopped
    // between the two steps: finish it, logged in as that account.
    if (await getCanCreateFirstOrganization()) {
      if (await authStore.checkAuth()) {
        step = 'organization';
      } else {
        toast('Log in to finish setting up.');
        push('/login');
      }
      return;
    }

    toast('Initial setup is already complete. Please log in.');
    push('/login');
  });

  // Setup is done: the account is logged in and owns the organization
  async function finishSetup() {
    const response = await fetch(config.BACKEND_URL + '/v1/user/me', {
      method: 'GET',
      credentials: 'include',
    });
    if (response.ok) {
      authStore.setAuthenticated((await response.json()).result);
    }
    toast('Setup complete.');
    push('/search');
  }

  async function handleSubmitOrganization(event: Event) {
    event.preventDefault();

    formError = '';

    const trimmedName = organizationName.trim();
    if (!trimmedName) {
      organizationNameError = 'Organization name is required';
      return;
    }
    organizationNameError = '';

    isSubmitting = true;

    try {
      const response = await fetch(
        config.BACKEND_URL + '/v1/organization/bootstrap',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ name: trimmedName }),
        },
      );

      const errorData = response.ok
        ? {}
        : await response.json().catch(() => ({}));

      if (response.ok) {
        await finishSetup();
        return;
      }

      if (
        response.status === 409 &&
        errorData?.code === 'FIRST_ORGANIZATION_ALREADY_CREATED'
      ) {
        toast('Initial setup is already complete. Please log in.');
        push('/login');
        return;
      }

      // The login from step 1 has gone (expired, or another browser)
      if (response.status === 401 || response.status === 403) {
        toast('Log in to finish setting up.');
        push('/login');
        return;
      }

      if (response.status === 400 && Array.isArray(errorData?.message)) {
        formError = (errorData.message as string[]).join(', ');
        return;
      }

      formError = 'Failed to create the organization. Please try again.';
    } catch {
      formError = 'Failed to create the organization. Please try again.';
    } finally {
      isSubmitting = false;
    }
  }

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

      // The backend logs the new account in, so it can name the
      // organization next
      if (response.ok) {
        step = 'organization';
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
      <p
        class="text-muted-foreground text-center text-sm"
        data-testid="bootstrap-step"
      >
        Step {step === 'user' ? 1 : 2} of 2
      </p>

      <h1
        class="text-foreground text-center text-3xl font-bold tracking-tight md:text-4xl"
      >
        {step === 'organization'
          ? 'Name Your Organization'
          : 'Create Your First User'}
      </h1>

      <p class="text-muted-foreground text-center text-sm">
        {step === 'organization'
          ? 'You own it, so you can do everything in it. Everyone you add later joins it.'
          : 'This is only available during initial setup. Next, you name your organization.'}
      </p>

      {#if step === 'organization'}
        <form onsubmit={handleSubmitOrganization} class="mt-8 space-y-4">
          <div class="space-y-2">
            <Input
              id="organization-name"
              type="text"
              bind:value={organizationName}
              placeholder="Organization name"
              maxlength={255}
              disabled={isSubmitting}
              aria-invalid={organizationNameError ? 'true' : 'false'}
            />
            {#if organizationNameError}
              <p class="text-destructive text-sm">{organizationNameError}</p>
            {/if}
          </div>

          {#if formError}
            <p class="text-destructive text-sm">{formError}</p>
          {/if}

          <Button type="submit" disabled={isSubmitting} class="w-full">
            {isSubmitting ? 'Creating Organization...' : 'Create Organization'}
          </Button>
        </form>
      {:else}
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
      {/if}

      <div class="mt-6 flex justify-center">
        <StuckLink />
      </div>
    </div>
  </div>
</div>
