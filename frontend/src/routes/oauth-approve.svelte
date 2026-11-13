<script lang="ts">
  import { onMount } from 'svelte';
  import { querystring } from 'svelte-spa-router';
  import { get } from 'svelte/store';
  import { toast } from 'svelte-sonner';
  import { ShieldCheck } from 'lucide-svelte';

  import { Button } from '$lib/components/ui/button';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';

  // No authGuard on this route, same reasoning as oauth-register.svelte -
  // see Trello card 3JpaUeMf. OauthFlowController's GET /oauth/authorize
  // only ever redirects here when a session already exists (the
  // genuinely-logged-out case still gets the old backend-rendered login
  // form - splitting that into its own ticket was the explicit scope
  // decision, see the investigation comment on 3JpaUeMf), so in practice
  // this page always has a session by the time it loads. Left unguarded
  // anyway for robustness: authenticatedFetch already redirects to
  // /login on a real 401 from POST /oauth/consent below, so there's no
  // extra handling needed for the edge case where it doesn't.
  //
  // Params come from the hash's own query string (#/oauth-approve?...),
  // not window.location.search - see OauthFlowController.buildRedirectUrl
  // and Trello kH4G2s62 for why.
  const params = new URLSearchParams(get(querystring) ?? '');
  const clientId = params.get('client_id');
  const redirectUri = params.get('redirect_uri');
  const oauthState = params.get('state');
  const codeChallenge = params.get('code_challenge');
  const codeChallengeMethod = params.get('code_challenge_method');
  const resource = params.get('resource');

  const missingParams = !(
    clientId &&
    redirectUri &&
    codeChallenge &&
    codeChallengeMethod &&
    resource
  );

  let isLoadingClient = $state(!missingParams);
  let clientLabel = $state('');
  let isSubmitting = $state(false);

  async function fetchClientInfo() {
    if (!clientId) return;
    try {
      const response = await fetch(
        `${config.BACKEND_URL}/oauth/client-info?client_id=${encodeURIComponent(clientId)}`,
      );
      if (!response.ok) {
        throw new Error('Failed to load client info');
      }
      const data = await response.json();
      clientLabel = data.client_name || data.client_id;
    } catch (error) {
      console.error('Failed to load OAuth client info:', error);
      // Falls back to the raw client_id below - still lets the user
      // make an informed decision even if the name lookup fails.
      clientLabel = clientId!;
    } finally {
      isLoadingClient = false;
    }
  }

  async function respond(approve: boolean) {
    isSubmitting = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/oauth/consent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            approve,
            client_id: clientId,
            redirect_uri: redirectUri,
            state: oauthState,
            code_challenge: codeChallenge,
            code_challenge_method: codeChallengeMethod,
            resource,
          }),
        },
      );

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || 'Failed to complete authorization');
      }

      const { redirectUrl } = await response.json();
      window.location.href = redirectUrl;
    } catch (error) {
      console.error('Failed to respond to OAuth consent:', error);
      toast.error('Error', {
        description:
          error instanceof Error
            ? error.message
            : 'Failed to complete authorization',
      });
      isSubmitting = false;
    }
  }

  onMount(() => {
    fetchClientInfo();
  });
</script>

<div class="bg-background flex min-h-screen items-center justify-center p-6">
  <div class="w-full max-w-md space-y-6 text-center">
    {#if missingParams}
      <header>
        <h1 class="text-foreground text-2xl font-bold tracking-tight">
          Invalid Authorization Request
        </h1>
        <p class="text-muted-foreground mt-2">
          This link is missing required parameters.
        </p>
      </header>
    {:else}
      <header class="flex flex-col items-center gap-3">
        <ShieldCheck class="text-primary h-10 w-10" />
        <h1 class="text-foreground text-2xl font-bold tracking-tight">
          Allow access?
        </h1>
        {#if isLoadingClient}
          <Skeleton class="h-5 w-64" />
        {:else}
          <p class="text-muted-foreground">
            <strong class="text-foreground">{clientLabel}</strong> wants to access
            your Yew Search data via MCP.
          </p>
        {/if}
      </header>

      <div class="flex justify-center gap-2">
        <Button
          variant="outline"
          disabled={isSubmitting || isLoadingClient}
          onclick={() => respond(false)}
        >
          Deny
        </Button>
        <Button
          disabled={isSubmitting || isLoadingClient}
          onclick={() => respond(true)}
        >
          {isSubmitting ? 'Allowing...' : 'Allow'}
        </Button>
      </div>
    {/if}
  </div>
</div>
