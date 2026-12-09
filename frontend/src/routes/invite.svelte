<script lang="ts">
  // Signing up from an invitation link (/#/invite/<id>).
  // No login needed: the link's id is the credential. The invitation is
  // looked up first, so a dead link says so before anyone fills in a form.
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';
  import { push } from 'svelte-spa-router';

  import { Input } from '$lib/components/ui/input';
  import { PasswordInput } from '$lib/components/ui/password-input';
  import { Label } from '$lib/components/ui/label';
  import { Button } from '$lib/components/ui/button';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import { Toaster } from '$lib/components/ui/sonner';

  import { config } from '$lib/config';
  import { authStore } from '$lib/stores/auth';

  interface Props {
    params: { id: string };
  }

  let { params }: Props = $props();

  interface Invitation {
    id: string;
    email: string;
    organizationName: string;
    teamName: string;
  }

  let invitation = $state<Invitation | null>(null);
  let isLoading = $state(true);
  // The link is unknown, revoked or already used
  let isDead = $state(false);

  let name = $state('');
  let password = $state('');
  let confirmPassword = $state('');
  let error = $state('');
  let isSubmitting = $state(false);

  const signUpUrl = () =>
    `${config.BACKEND_URL}/v1/invitation/${encodeURIComponent(params.id)}/sign-up`;

  onMount(async () => {
    try {
      const response = await fetch(signUpUrl(), { credentials: 'include' });
      if (response.ok) {
        invitation = (await response.json()).result;
      } else {
        isDead = true;
      }
    } catch (err) {
      console.error('Failed to load invitation:', err);
      isDead = true;
    } finally {
      isLoading = false;
    }
  });

  async function handleSubmit(event: Event) {
    event.preventDefault();
    error = '';

    if (password.length < 8) {
      error = 'Your password needs at least 8 characters.';
      return;
    }
    if (password !== confirmPassword) {
      error = 'The passwords do not match.';
      return;
    }

    isSubmitting = true;
    try {
      const response = await fetch(signUpUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ name: name.trim() || undefined, password }),
      });

      if (response.status === 404) {
        invitation = null;
        isDead = true;
        return;
      }
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        const message = Array.isArray(body?.message)
          ? body.message.join(', ')
          : body?.message;
        error = message || 'Signing up failed. Please try again.';
        return;
      }

      // Signed in by the sign-up itself
      const me = await fetch(`${config.BACKEND_URL}/v1/user/me`, {
        credentials: 'include',
      });
      if (me.ok) {
        authStore.setAuthenticated((await me.json()).result);
      }
      toast.success('Welcome to Yew Search');
      push('/search');
    } catch (err) {
      console.error('Sign-up failed:', err);
      error = 'Signing up failed. Please try again.';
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
      {#if isLoading}
        <div class="space-y-4">
          <Skeleton class="mx-auto h-9 w-48" />
          <Skeleton class="h-5 w-full" />
          <Skeleton class="h-9 w-full" />
          <Skeleton class="h-9 w-full" />
        </div>
      {:else if isDead || !invitation}
        <div class="space-y-4 text-center">
          <h1
            class="text-foreground text-3xl font-bold tracking-tight md:text-4xl"
          >
            Invitation Not Found
          </h1>
          <p class="text-muted-foreground">
            This invitation link doesn't work. It may have been used already or
            revoked. Ask whoever invited you for a new link.
          </p>
          <Button variant="outline" href="/#/login">Log In</Button>
        </div>
      {:else}
        <div class="space-y-2 text-center">
          <h1
            class="text-foreground text-3xl font-bold tracking-tight md:text-4xl"
          >
            Join Yew Search
          </h1>
          <p class="text-muted-foreground">
            You've been invited to join
            <span class="text-foreground font-medium"
              >{invitation.organizationName}</span
            >
            on the
            <span class="text-foreground font-medium"
              >{invitation.teamName}</span
            > team.
          </p>
        </div>

        <form onsubmit={handleSubmit} class="space-y-4">
          <div class="space-y-1.5">
            <Label for="invite-email">Email</Label>
            <Input
              id="invite-email"
              type="email"
              value={invitation.email}
              readonly
              disabled
            />
          </div>

          <div class="space-y-1.5">
            <Label for="invite-name">Name</Label>
            <Input
              id="invite-name"
              bind:value={name}
              placeholder="Jane Doe"
              autocomplete="name"
              disabled={isSubmitting}
            />
          </div>

          <div class="space-y-1.5">
            <Label for="invite-password">Password</Label>
            <PasswordInput
              id="invite-password"
              bind:value={password}
              placeholder="At least 8 characters"
              disabled={isSubmitting}
            />
          </div>

          <div class="space-y-1.5">
            <Label for="invite-confirm-password">Confirm Password</Label>
            <PasswordInput
              id="invite-confirm-password"
              bind:value={confirmPassword}
              placeholder="Re-enter password"
              disabled={isSubmitting}
            />
          </div>

          {#if error}
            <p class="text-destructive text-sm" role="alert">{error}</p>
          {/if}

          <Button type="submit" disabled={isSubmitting} class="w-full">
            {isSubmitting ? 'Signing Up...' : 'Sign Up'}
          </Button>
        </form>
      {/if}
    </div>
  </div>
</div>
