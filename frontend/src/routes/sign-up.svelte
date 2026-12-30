<script lang="ts">
  // Signing up (/#/sign-up): one form makes the account and the organization
  // it owns, in one request, and logs it in. The first account on a new
  // install comes here; after that only when the server allows open sign-up
  // (ALLOW_SIGNUP). Joining someone else's organization is by invitation.
  import StuckLink from '$lib/components/StuckLink.svelte';
  import { onMount } from 'svelte';
  import { push } from 'svelte-spa-router';
  import { toast } from 'svelte-sonner';

  import { Input } from '$lib/components/ui/input';
  import { PasswordInput } from '$lib/components/ui/password-input';
  import { Label } from '$lib/components/ui/label';
  import { Button } from '$lib/components/ui/button';
  import { Toaster } from '$lib/components/ui/sonner';

  import { openOrganization } from '$lib/active-organization';
  import { readSignUpStatus } from '$lib/sign-up';
  import { config } from '$lib/config';

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  // Until the status is known, so a closed server never flashes the form
  let isReady = $state(false);
  let firstRun = $state(false);

  let name = $state('');
  let email = $state('');
  let password = $state('');
  let confirmPassword = $state('');
  let organizationName = $state('');

  let emailError = $state('');
  let passwordError = $state('');
  let confirmPasswordError = $state('');
  let organizationNameError = $state('');
  let formError = $state('');

  let isSubmitting = $state(false);

  onMount(async () => {
    const status = await readSignUpStatus();
    if (status && !status.canSignUp) {
      toast('Sign-up is closed here. Ask someone for an invitation.');
      push('/login');
      return;
    }
    firstRun = status?.firstRun ?? false;
    isReady = true;
  });

  function validate(): boolean {
    const trimmedEmail = email.trim();
    emailError = !trimmedEmail
      ? 'Email is required'
      : emailRegex.test(trimmedEmail)
        ? ''
        : 'Please enter a valid email address';
    passwordError = !password
      ? 'Password is required'
      : password.length < 8
        ? 'Password must be at least 8 characters'
        : '';
    confirmPasswordError = !confirmPassword
      ? 'Please confirm your password'
      : confirmPassword !== password
        ? 'Passwords do not match'
        : '';
    organizationNameError = organizationName.trim()
      ? ''
      : 'Organization name is required';
    return (
      !emailError &&
      !passwordError &&
      !confirmPasswordError &&
      !organizationNameError
    );
  }

  async function handleSubmit(event: Event) {
    event.preventDefault();
    formError = '';
    if (!validate()) {
      return;
    }

    isSubmitting = true;
    try {
      const response = await fetch(`${config.BACKEND_URL}/v1/user/sign-up`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
          organizationName: organizationName.trim(),
        }),
      });

      if (response.ok) {
        // Logged in by the sign-up. A full load into the new organization,
        // so nothing from before the account existed is kept.
        const { result } = await response.json();
        openOrganization(result.organization.id);
        return;
      }

      const errorData = await response.json().catch(() => ({}));
      if (errorData?.code === 'SIGN_UP_CLOSED') {
        toast('Sign-up is closed here. Ask someone for an invitation.');
        push('/login');
        return;
      }
      if (errorData?.code === 'USER_ALREADY_EXISTS') {
        formError = 'This email already has an account. Log in instead.';
        return;
      }
      if (response.status === 400 && Array.isArray(errorData?.message)) {
        formError = (errorData.message as string[]).join(', ');
        return;
      }
      formError = 'Signing up failed. Please try again.';
    } catch {
      formError = 'Signing up failed. Please try again.';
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
      <div class="space-y-2 text-center">
        <h1
          class="text-foreground text-3xl font-bold tracking-tight md:text-4xl"
        >
          Sign Up
        </h1>
        <p class="text-muted-foreground text-sm" data-testid="sign-up-intro">
          {firstRun
            ? 'Create the first account on this server, and the organization it owns.'
            : 'Create your account and your own organization. You own it, so you can do everything in it.'}
        </p>
      </div>

      {#if isReady}
        <form onsubmit={handleSubmit} class="space-y-4">
          <div class="space-y-1.5">
            <Label for="sign-up-name">Name</Label>
            <Input
              id="sign-up-name"
              bind:value={name}
              placeholder="Name (optional)"
              autocomplete="name"
              disabled={isSubmitting}
            />
          </div>

          <div class="space-y-1.5">
            <Label for="sign-up-email">Email</Label>
            <Input
              id="sign-up-email"
              type="email"
              bind:value={email}
              placeholder="Email"
              autocomplete="email"
              disabled={isSubmitting}
              aria-invalid={emailError ? 'true' : 'false'}
            />
            {#if emailError}
              <p class="text-destructive text-sm">{emailError}</p>
            {/if}
          </div>

          <div class="space-y-1.5">
            <Label for="sign-up-password">Password</Label>
            <PasswordInput
              id="sign-up-password"
              bind:value={password}
              placeholder="Password"
              disabled={isSubmitting}
              aria-invalid={passwordError ? 'true' : 'false'}
            />
            {#if passwordError}
              <p class="text-destructive text-sm">{passwordError}</p>
            {/if}
          </div>

          <div class="space-y-1.5">
            <Label for="sign-up-confirm-password">Confirm Password</Label>
            <PasswordInput
              id="sign-up-confirm-password"
              bind:value={confirmPassword}
              placeholder="Confirm Password"
              disabled={isSubmitting}
              aria-invalid={confirmPasswordError ? 'true' : 'false'}
            />
            {#if confirmPasswordError}
              <p class="text-destructive text-sm">{confirmPasswordError}</p>
            {/if}
          </div>

          <div class="space-y-1.5">
            <Label for="sign-up-organization">Organization Name</Label>
            <Input
              id="sign-up-organization"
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
            <p class="text-destructive text-sm" role="alert">{formError}</p>
          {/if}

          <Button type="submit" disabled={isSubmitting} class="w-full">
            {isSubmitting ? 'Signing Up...' : 'Sign Up'}
          </Button>
        </form>

        {#if !firstRun}
          <p class="text-muted-foreground text-center text-sm">
            Already have an account?
            <a class="text-foreground underline" href="/#/login">Log in</a>
          </p>
        {/if}
      {/if}

      <div class="mt-6 flex justify-center">
        <StuckLink />
      </div>
    </div>
  </div>
</div>
