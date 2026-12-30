<script lang="ts">
  // An invitation link (/#/invite/<id>). Joining an organization always
  // takes a yes from the person invited: nobody is added without accepting.
  // - Signed out, no account yet: sign up (the account and its own
  //   organization), then accept.
  // - Signed out, with an account: log in, then come back here to accept.
  // - Signed in: accept or decline, but only as the invited email.
  // The link's id is the credential, so the invitation is read without a
  // login, and a dead or expired link says so before any form.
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
  import { openOrganization } from '$lib/active-organization';

  interface Props {
    params: { id: string };
  }

  let { params }: Props = $props();

  interface Invitation {
    id: string;
    email: string;
    organizationName: string;
    teamName: string;
    createdByName: string;
    expiresAt: string;
    hasAccount: boolean;
  }

  let invitation = $state<Invitation | null>(null);
  let isLoading = $state(true);
  // Unknown, revoked, already used, or expired
  let deadReason = $state<'not-found' | 'expired' | null>(null);
  // The email of whoever is signed in, or null when signed out
  let signedInEmail = $state<string | null>(null);

  let name = $state('');
  let password = $state('');
  let confirmPassword = $state('');
  let organizationName = $state('Personal');
  let error = $state('');
  let isSubmitting = $state(false);

  const invitationUrl = (action: string) =>
    `${config.BACKEND_URL}/v1/invitation/${encodeURIComponent(params.id)}/${action}`;

  const isInvitedAccount = $derived(
    !!invitation && signedInEmail === invitation.email.toLowerCase(),
  );

  const expires = $derived(
    invitation
      ? new Date(invitation.expiresAt).toLocaleDateString(undefined, {
          dateStyle: 'medium',
        })
      : '',
  );

  async function readSignedInEmail(): Promise<string | null> {
    try {
      const response = await fetch(`${config.BACKEND_URL}/v1/user/me`, {
        credentials: 'include',
      });
      if (!response.ok) {
        return null;
      }
      const user = (await response.json()).result;
      authStore.setAuthenticated(user);
      return typeof user?.email === 'string' ? user.email.toLowerCase() : null;
    } catch {
      return null;
    }
  }

  // A dead link reads the same whichever request found it
  function markDead(status: number): boolean {
    if (status === 404) {
      deadReason = 'not-found';
      return true;
    }
    if (status === 410) {
      deadReason = 'expired';
      return true;
    }
    return false;
  }

  function messageOf(body: any, fallback: string): string {
    const message = Array.isArray(body?.message)
      ? body.message.join(', ')
      : body?.message;
    return message || fallback;
  }

  onMount(async () => {
    try {
      const [response, email] = await Promise.all([
        fetch(invitationUrl('sign-up'), { credentials: 'include' }),
        readSignedInEmail(),
      ]);
      signedInEmail = email;
      if (response.ok) {
        invitation = (await response.json()).result;
      } else if (!markDead(response.status)) {
        deadReason = 'not-found';
      }
    } catch (err) {
      console.error('Failed to load invitation:', err);
      deadReason = 'not-found';
    } finally {
      isLoading = false;
    }
  });

  async function handleSignUp(event: Event) {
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
      const response = await fetch(invitationUrl('sign-up'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: name.trim() || undefined,
          password,
          organizationName: organizationName.trim() || undefined,
        }),
      });

      if (markDead(response.status)) {
        return;
      }
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        if (body?.code === 'USER_ALREADY_EXISTS' && invitation) {
          // Someone made the account meanwhile: logging in is the way now
          invitation = { ...invitation, hasAccount: true };
          return;
        }
        error = messageOf(body, 'Signing up failed. Please try again.');
        return;
      }

      // Signed in by the sign-up, but not in the organization yet: that
      // still takes accepting, below
      signedInEmail = await readSignedInEmail();
    } catch (err) {
      console.error('Sign-up failed:', err);
      error = 'Signing up failed. Please try again.';
    } finally {
      isSubmitting = false;
    }
  }

  async function handleAccept() {
    error = '';
    isSubmitting = true;
    try {
      const response = await fetch(invitationUrl('accept'), {
        method: 'POST',
        credentials: 'include',
      });
      if (markDead(response.status)) {
        return;
      }
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        if (body?.code === 'INVITATION_EMAIL_MISMATCH') {
          error = `This invitation is for ${invitation?.email}. Log in with that account to accept it.`;
        } else if (body?.code === 'ALREADY_MEMBER') {
          error = `You're already in ${invitation?.organizationName}.`;
        } else {
          error = messageOf(body, 'Accepting failed. Please try again.');
        }
        return;
      }
      toast.success(`You joined ${invitation?.organizationName}`);
      openOrganization(body.result.organizationId);
    } catch (err) {
      console.error('Accepting failed:', err);
      error = 'Accepting failed. Please try again.';
    } finally {
      isSubmitting = false;
    }
  }

  async function handleDecline() {
    error = '';
    isSubmitting = true;
    try {
      const response = await fetch(invitationUrl('decline'), {
        method: 'POST',
        credentials: 'include',
      });
      if (markDead(response.status)) {
        return;
      }
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        error =
          body?.code === 'INVITATION_EMAIL_MISMATCH'
            ? `This invitation is for ${invitation?.email}. Log in with that account to decline it.`
            : messageOf(body, 'Declining failed. Please try again.');
        return;
      }
      toast('Invitation declined');
      push('/search');
    } catch (err) {
      console.error('Declining failed:', err);
      error = 'Declining failed. Please try again.';
    } finally {
      isSubmitting = false;
    }
  }

  // Signed in as someone else: log out, then log in as the invited account
  async function handleSwitchAccount() {
    await fetch(`${config.BACKEND_URL}/v1/user-session/me`, {
      method: 'DELETE',
      credentials: 'include',
    }).catch(() => null);
    authStore.clearAuth();
    push(`/login?next=${encodeURIComponent(`/invite/${params.id}`)}`);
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
      {:else if deadReason || !invitation}
        <div class="space-y-4 text-center">
          <h1
            class="text-foreground text-3xl font-bold tracking-tight md:text-4xl"
          >
            {deadReason === 'expired'
              ? 'Invitation Expired'
              : 'Invitation Not Found'}
          </h1>
          <p class="text-muted-foreground">
            {deadReason === 'expired'
              ? 'This invitation link has expired.'
              : "This invitation link doesn't work. It may have been used already or revoked."}
            Ask whoever invited you for a new link.
          </p>
          <Button variant="outline" href="/#/login">Log In</Button>
        </div>
      {:else}
        <div class="space-y-2 text-center">
          <h1
            class="text-foreground text-3xl font-bold tracking-tight md:text-4xl"
          >
            Join {invitation.organizationName}
          </h1>
          <p class="text-muted-foreground" data-testid="invite-summary">
            {invitation.createdByName || 'Someone'} invited
            <span class="text-foreground font-medium">{invitation.email}</span>
            to join
            <span class="text-foreground font-medium"
              >{invitation.organizationName}</span
            >
            on the
            <span class="text-foreground font-medium"
              >{invitation.teamName}</span
            >
            team. The link works until {expires}.
          </p>
        </div>

        <div
          class="bg-muted/50 text-muted-foreground space-y-1 rounded-md border p-4 text-sm"
          data-testid="invite-visibility"
        >
          <p class="text-foreground font-medium">What They'll Be Able to See</p>
          <p>
            The owner and admins of {invitation.organizationName} can see the searches
            and answers you make in it, and the integrations you connect there. They
            can't see anything from your other organizations.
          </p>
        </div>

        {#if signedInEmail && !isInvitedAccount}
          <div class="space-y-4 text-center" data-testid="invite-mismatch">
            <p class="text-destructive text-sm" role="alert">
              You're logged in as {signedInEmail}, but this invitation is for
              {invitation.email}.
            </p>
            <Button
              variant="outline"
              onclick={handleSwitchAccount}
              class="w-full"
            >
              Log In as {invitation.email}
            </Button>
          </div>
        {:else if signedInEmail}
          <div class="space-y-3">
            {#if error}
              <p class="text-destructive text-sm" role="alert">{error}</p>
            {/if}
            <Button
              onclick={handleAccept}
              disabled={isSubmitting}
              class="w-full"
            >
              {isSubmitting ? 'Joining...' : 'Accept Invitation'}
            </Button>
            <Button
              variant="outline"
              onclick={handleDecline}
              disabled={isSubmitting}
              class="w-full"
            >
              Decline
            </Button>
          </div>
        {:else if invitation.hasAccount}
          <div class="space-y-3 text-center">
            <p class="text-muted-foreground text-sm">
              {invitation.email} already has an account. Log in to accept.
            </p>
            <Button
              href={`/#/login?next=${encodeURIComponent(`/invite/${params.id}`)}`}
              class="w-full"
            >
              Log In to Accept
            </Button>
          </div>
        {:else}
          <form onsubmit={handleSignUp} class="space-y-4">
            <p class="text-muted-foreground text-sm">
              First, make your account. It comes with an organization of your
              own, which only you are in. Then you can accept.
            </p>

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

            <div class="space-y-1.5">
              <Label for="invite-organization">Your Organization's Name</Label>
              <Input
                id="invite-organization"
                bind:value={organizationName}
                maxlength={255}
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
      {/if}
    </div>
  </div>
</div>
