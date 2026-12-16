<script lang="ts">
  // The integrations shared with a team (Trello 8rgMr2wW), like repos given
  // to a GitHub team. Only an integration's owner shares or unshares it.
  import { onMount } from 'svelte';
  import { push } from 'svelte-spa-router';
  import { toast } from 'svelte-sonner';
  import { Plus, X } from 'lucide-svelte';

  import { apiRequest, readAll, type ApiMany } from '$lib/resource';
  import { config } from '$lib/config';
  import { currentUserId } from '$lib/current-user';
  import { Button } from '$lib/components/ui/button';
  import { Label } from '$lib/components/ui/label';
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
  } from '$lib/components/ui/select';
  import * as Dialog from '$lib/components/ui/dialog';
  import IconButton from '$lib/components/IconButton.svelte';
  import ListSkeleton from '$lib/components/ListSkeleton.svelte';

  interface Share {
    id: string;
    userIntegrationId: string;
    userIntegrationName: string | null;
    userIntegrationDomain: string;
    ownerUserId: string;
  }
  interface Integration {
    id: string;
    name: string | null;
    integrationDomain: string;
    userId: string;
  }

  let { teamId }: { teamId: string } = $props();

  interface Manifest {
    domain: string;
    name: string;
    description?: string;
  }

  let shares = $state<Share[]>([]);
  // The integration catalog, for names and descriptions (domain -> manifest)
  let manifests = $state<Record<string, Manifest>>({});
  let owners = $state<Record<string, string>>({});
  let me = $state<string | null>(null);
  let isLoading = $state(true);
  let isOpen = $state(false);
  let mine = $state<Integration[]>([]);
  let selectedId = $state('');
  let isSaving = $state(false);

  const shareable = $derived(
    mine.filter((i) => !shares.some((s) => s.userIntegrationId === i.id)),
  );
  const selected = $derived(shareable.find((i) => i.id === selectedId));

  // Like the Integrations page: its own name, else the catalog's name for
  // its kind (e.g. "Gmail"), else the domain
  function label(name: string | null, domain: string) {
    return name || manifests[domain]?.name || domain;
  }

  function iconOf(domain: string) {
    return `${config.BACKEND_URL}/v1/integration/${domain}/icon.png`;
  }

  async function loadManifests() {
    try {
      const catalog = await readAll<Manifest>('integration');
      manifests = Object.fromEntries(catalog.map((m) => [m.domain, m]));
    } catch (error) {
      console.error(error);
    }
  }

  function showError(error: unknown) {
    console.error(error);
    toast.error('Error', {
      description: error instanceof Error ? error.message : String(error),
    });
  }

  async function load() {
    isLoading = true;
    try {
      shares = (
        await apiRequest<ApiMany<Share>>(
          `team-user-integration?teamId=${teamId}`,
        )
      ).results;
      const ownerIds = [...new Set(shares.map((s) => s.ownerUserId))];
      if (ownerIds.length > 0) {
        const query = new URLSearchParams({ limit: '100' });
        ownerIds.forEach((id) => query.append('inIds[]', id));
        const users = (
          await apiRequest<
            ApiMany<{ id: string; name: string; email: string }>
          >(`user?${query}`)
        ).results;
        owners = Object.fromEntries(
          users.map((u) => [u.id, u.name || u.email]),
        );
      }
    } catch (error) {
      showError(error);
    } finally {
      isLoading = false;
    }
  }

  async function openShare() {
    isOpen = true;
    selectedId = '';
    try {
      const all = await readAll<Integration>('user-integration');
      mine = all.filter((i) => i.userId === me);
    } catch (error) {
      showError(error);
    }
  }

  async function handleShare() {
    isSaving = true;
    try {
      await apiRequest('team-user-integration', 'POST', {
        teamId,
        userIntegrationId: selectedId,
      });
      toast.success('Success', { description: 'Shared with the team.' });
      isOpen = false;
      await load();
    } catch (error) {
      showError(error);
    } finally {
      isSaving = false;
    }
  }

  async function unshare(share: Share) {
    try {
      await apiRequest(`team-user-integration/${share.id}`, 'DELETE');
      toast.success('Success', { description: 'No longer shared.' });
      await load();
    } catch (error) {
      showError(error);
    }
  }

  onMount(async () => {
    me = await currentUserId();
    await Promise.all([load(), loadManifests()]);
  });
</script>

<header class="mb-8 flex items-start justify-between gap-4">
  <div>
    <h2 class="text-xl font-semibold">Integrations</h2>
    <p class="text-muted-foreground mt-2">
      Integrations their owners shared with this team. Everyone on the team can
      read and search them; only their owners can change them.
    </p>
  </div>
  <IconButton label="Share an Integration" class="shrink-0" onclick={openShare}>
    <Plus class="h-4 w-4" />
  </IconButton>
</header>

{#if isLoading}
  <ListSkeleton />
{:else if shares.length === 0}
  <div class="py-12 text-center">
    <p class="text-muted-foreground text-lg">Nothing shared yet</p>
  </div>
{:else}
  <ul>
    {#each shares as share (share.id)}
      {@const name = label(
        share.userIntegrationName,
        share.userIntegrationDomain,
      )}
      <li class="border-border border-b">
        <div
          class="hover:bg-accent/50 flex items-center justify-between gap-4 px-2 py-4 transition-colors"
        >
          <button
            type="button"
            class="flex min-w-0 items-center gap-4 text-left"
            onclick={() => push(`/user-integration/${share.userIntegrationId}`)}
          >
            <img
              src={iconOf(share.userIntegrationDomain)}
              alt={`${name} icon`}
              onerror={(e) => {
                (e.currentTarget as HTMLImageElement).src = '/images/icon.png';
              }}
              class="h-12 w-12 shrink-0 rounded"
            />
            <div class="flex min-w-0 flex-col gap-1">
              <h3 class="text-foreground truncate text-lg font-semibold">
                {name}
              </h3>
              {#if manifests[share.userIntegrationDomain]?.description}
                <p class="text-muted-foreground truncate text-sm">
                  {manifests[share.userIntegrationDomain].description}
                </p>
              {/if}
              <p class="text-muted-foreground text-xs">
                {share.ownerUserId === me
                  ? 'Shared by you'
                  : `Shared by ${owners[share.ownerUserId] ?? 'someone'}`}
              </p>
            </div>
          </button>
          {#if share.ownerUserId === me}
            <IconButton
              label={`Stop sharing ${label(share.userIntegrationName, share.userIntegrationDomain)}`}
              variant="destructive"
              onclick={() => unshare(share)}
            >
              <X class="h-4 w-4" />
            </IconButton>
          {/if}
        </div>
      </li>
    {/each}
  </ul>
{/if}

<Dialog.Root bind:open={isOpen}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>Share an Integration</Dialog.Title>
      <Dialog.Description>
        {shareable.length === 0
          ? 'All your integrations are already shared with this team.'
          : 'Choose one of your integrations. The team can then do with it what its permissions allow.'}
      </Dialog.Description>
    </Dialog.Header>
    {#if shareable.length > 0}
      <div class="space-y-1.5">
        <Label for="share-integration">Integration</Label>
        <Select
          type="single"
          value={selectedId}
          onValueChange={(value) => (selectedId = value)}
        >
          <SelectTrigger id="share-integration" class="w-full">
            {selected
              ? label(selected.name, selected.integrationDomain)
              : 'Choose an integration'}
          </SelectTrigger>
          <SelectContent>
            {#each shareable as integration (integration.id)}
              <SelectItem
                value={integration.id}
                label={label(integration.name, integration.integrationDomain)}
              />
            {/each}
          </SelectContent>
        </Select>
      </div>
    {/if}
    <Dialog.Footer>
      <Button variant="outline" onclick={() => (isOpen = false)}>Cancel</Button>
      <Button onclick={handleShare} disabled={isSaving || !selected}>
        {isSaving ? 'Sharing...' : 'Share'}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
