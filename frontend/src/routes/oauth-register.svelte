<script lang="ts">
  import { push } from 'svelte-spa-router';
  import { toast } from 'svelte-sonner';
  import { Copy, Check } from 'lucide-svelte';

  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';

  // No authGuard on this route - see Trello card bkKiPFVY. The backend's
  // /oauth/authorize and /oauth/consent redirect here via a registered
  // client's redirect_uri ("https://app.yewsearch.com/#/oauth-register"),
  // appended with a real ?code=...&state=... query string (before the
  // hash - see OauthFlowController.redirectWithCode, which uses
  // URL.searchParams.set() on a URL object, preserving the hash fragment
  // rather than appending after it). That landing can happen before this
  // tab has ever established its own app session, so gating this page
  // behind authGuard would redirect it away before the code is ever
  // readable - the exact bug this page exists to fix.
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const oauthState = params.get('state');
  const error = params.get('error');

  const COPIED_RESET_MS = 10000;
  let justCopied = $state(false);

  async function handleCopy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      toast.success('Copied', { description: 'Authorization code copied to clipboard' });
      justCopied = true;
      setTimeout(() => {
        justCopied = false;
      }, COPIED_RESET_MS);
    } catch (err) {
      console.error('Failed to copy code:', err);
      toast.error('Error', { description: 'Failed to copy to clipboard' });
    }
  }

  function handleReturnToSearch() {
    push('/search');
  }
</script>

<div class="bg-background flex min-h-screen items-center justify-center p-6">
  <div class="w-full max-w-md space-y-6">
    <header class="text-center">
      <h1 class="text-foreground text-2xl font-bold tracking-tight">
        OAuth Authorization
      </h1>
      <p class="text-muted-foreground mt-2">
        {#if code}
          Copy this code to finish registering your client.
        {:else if error}
          Authorization failed.
        {:else}
          No authorization code was found in this URL.
        {/if}
      </p>
    </header>

    {#if code}
      <div class="space-y-2">
        <label for="oauth-code" class="text-foreground text-sm font-medium">
          Authorization Code
        </label>
        <Input id="oauth-code" value={code} readonly class="font-mono text-sm" />
        {#if oauthState}
          <p class="text-muted-foreground truncate text-xs">State: {oauthState}</p>
        {/if}
      </div>
    {:else if error}
      <p class="text-destructive text-center text-sm">{error}</p>
    {/if}

    <div class="flex justify-center gap-2">
      {#if code}
        <Button onclick={handleCopy} disabled={justCopied} class="gap-2">
          {#if justCopied}
            <Check class="h-4 w-4" />
            Copied
          {:else}
            <Copy class="h-4 w-4" />
            Copy
          {/if}
        </Button>
      {/if}
      <Button variant="outline" onclick={handleReturnToSearch}>
        Return to Search
      </Button>
    </div>
  </div>
</div>
