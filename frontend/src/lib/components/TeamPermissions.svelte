<script lang="ts">
  // What a team can do (Trello 8rgMr2wW). Everyone on the team gets it.
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';
  import { ChevronDown, ChevronRight } from 'lucide-svelte';

  import { apiRequest } from '$lib/resource';
  import { BUNDLES, DISPLAY_ORDER, bundleOf } from '$lib/permission-bundles';
  import { Button } from '$lib/components/ui/button';
  import { Checkbox } from '$lib/components/ui/checkbox';
  import { Label } from '$lib/components/ui/label';
  import { Switch } from '$lib/components/ui/switch';
  import ListSkeleton from '$lib/components/ListSkeleton.svelte';

  let { teamId }: { teamId: string } = $props();

  let available = $state<string[]>([]);
  let saved = $state<string[]>([]);
  let held = $state<Set<string>>(new Set());
  let isLoading = $state(true);
  let canManage = $state(true);
  let isSaving = $state(false);
  let showAdvanced = $state(false);

  const isAdmin = $derived(held.has('*'));
  const isDirty = $derived(
    held.size !== saved.length || saved.some((p) => !held.has(p)),
  );
  const bundles = $derived(
    DISPLAY_ORDER.map((key) => {
      const bundle = BUNDLES.find((b) => b.key === key)!;
      const permissions = available.filter(
        (p) => p !== '*' && bundleOf(p).key === key,
      );
      const count = permissions.filter((p) => held.has(p)).length;
      return { ...bundle, permissions, count };
    }).filter((bundle) => bundle.permissions.length > 0),
  );

  async function load() {
    isLoading = true;
    try {
      const data = await apiRequest(`team-grant?teamId=${teamId}`);
      available = data.available;
      saved = data.results;
      held = new Set(data.results);
      canManage = true;
    } catch {
      canManage = false;
    } finally {
      isLoading = false;
    }
  }

  function setAll(permissions: string[], on: boolean) {
    const next = new Set(held);
    for (const p of permissions) {
      if (on) next.add(p);
      else next.delete(p);
    }
    held = next;
  }

  async function save() {
    isSaving = true;
    try {
      const data = await apiRequest('team-grant', 'PUT', {
        teamId,
        permissions: [...held],
      });
      saved = data.results;
      held = new Set(data.results);
      toast.success('Success', { description: 'Permissions saved.' });
    } catch (error) {
      console.error(error);
      toast.error('Error', {
        description: error instanceof Error ? error.message : String(error),
      });
    } finally {
      isSaving = false;
    }
  }

  onMount(load);
</script>

<header class="mb-6">
  <h2 class="text-xl font-semibold">Permissions</h2>
  <p class="text-muted-foreground mt-2">
    What everyone on this team can do. Someone on several teams can do what any
    of them can.
  </p>
</header>

{#if isLoading}
  <ListSkeleton />
{:else if !canManage}
  <p class="text-muted-foreground py-12 text-center">
    You can't see or change this team's permissions.
  </p>
{:else}
  <div class="space-y-3">
    <div class="flex items-center gap-3 rounded-md border p-4">
      <Switch
        id="permission-admin"
        checked={isAdmin}
        onCheckedChange={(on) => setAll(['*'], on)}
      />
      <Label for="permission-admin" class="flex flex-col items-start gap-1">
        <span>Admin</span>
        <span class="text-muted-foreground text-xs font-normal">
          Everything in this organization: configs, people, teams and
          permissions. Admins still only see integrations shared with a team
          they're on.
        </span>
      </Label>
    </div>

    {#if !isAdmin}
      {#each bundles as bundle (bundle.key)}
        <div class="flex items-center gap-3 rounded-md border p-4">
          <Switch
            id={`bundle-${bundle.key}`}
            checked={bundle.count === bundle.permissions.length}
            onCheckedChange={(on) => setAll(bundle.permissions, on)}
          />
          <Label
            for={`bundle-${bundle.key}`}
            class="flex flex-col items-start gap-1"
          >
            <span>
              {bundle.label}
              {#if bundle.count > 0 && bundle.count < bundle.permissions.length}
                <span class="text-muted-foreground text-xs font-normal">
                  (some: {bundle.count} of {bundle.permissions.length})
                </span>
              {/if}
            </span>
            <span class="text-muted-foreground text-xs font-normal">
              {bundle.description}
            </span>
          </Label>
        </div>
      {/each}

      <button
        type="button"
        class="text-muted-foreground hover:text-foreground flex items-center gap-1 pt-2 text-sm"
        onclick={() => (showAdvanced = !showAdvanced)}
      >
        {#if showAdvanced}
          <ChevronDown class="h-4 w-4" />
        {:else}
          <ChevronRight class="h-4 w-4" />
        {/if}
        Advanced: every permission
      </button>

      {#if showAdvanced}
        {#each bundles as bundle (bundle.key)}
          <section class="pt-2">
            <h3 class="mb-2 text-sm font-semibold">{bundle.label}</h3>
            <div class="grid grid-cols-1 gap-1 md:grid-cols-2">
              {#each bundle.permissions as permission (permission)}
                <label class="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={held.has(permission)}
                    onCheckedChange={(on) => setAll([permission], on === true)}
                  />
                  <code class="text-xs">{permission}</code>
                </label>
              {/each}
            </div>
          </section>
        {/each}
      {/if}
    {/if}
  </div>

  <div class="mt-6 flex justify-end gap-2">
    <Button
      variant="outline"
      disabled={!isDirty || isSaving}
      onclick={() => (held = new Set(saved))}>Undo</Button
    >
    <Button disabled={!isDirty || isSaving} onclick={save}>
      {isSaving ? 'Saving...' : 'Save'}
    </Button>
  </div>
{/if}
