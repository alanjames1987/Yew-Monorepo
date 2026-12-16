<script lang="ts">
  // What one person can do in an organization (Trello pdbQfza6). Everyone
  // holds the baseline; the owner holds everything. Nobody changes their
  // own, you can only give what you hold, and only admins take admin away
  // (Trello FE0TfPQU): the backend enforces it, this only locks the
  // switches that would be refused.
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';
  import { ChevronDown, ChevronRight } from 'lucide-svelte';

  import { apiRequest, type ApiOne } from '$lib/resource';
  import { BUNDLES, DISPLAY_ORDER, bundleOf } from '$lib/permission-bundles';
  import { Button } from '$lib/components/ui/button';
  import { Checkbox } from '$lib/components/ui/checkbox';
  import { Label } from '$lib/components/ui/label';
  import { Switch } from '$lib/components/ui/switch';
  import ListSkeleton from '$lib/components/ListSkeleton.svelte';

  let {
    organizationId,
    userId,
    onSaved,
  }: { organizationId: string; userId: string; onSaved?: () => void } =
    $props();

  let available = $state<string[]>([]);
  let baseline = $state<Set<string>>(new Set());
  let saved = $state<string[]>([]);
  let held = $state<Set<string>>(new Set());
  let isOwner = $state(false);
  let isLoading = $state(true);
  let canManage = $state(true);
  let isSaving = $state(false);
  let showAdvanced = $state(false);
  // What the person looking holds in this organization
  let viewerHeld = $state<Set<string>>(new Set());

  let isSelf = $state(false);
  const viewerIsAdmin = $derived(viewerHeld.has('*'));
  // Whether the person looking could give this permission: holding it, its
  // `.others` form, or `*`. Turning back on something they already had is
  // no change, so it's allowed too.
  const canTurnOn = (p: string) =>
    viewerIsAdmin ||
    viewerHeld.has(p) ||
    (!p.endsWith('.others') && viewerHeld.has(`${p}.others`)) ||
    saved.includes(p);

  const isAdmin = $derived(isOwner || held.has('*'));
  const isDirty = $derived(
    held.size !== saved.length || saved.some((p) => !held.has(p)),
  );
  // Baseline permissions count as held, and can't be switched off
  const has = (p: string) => baseline.has(p) || held.has(p);
  const bundles = $derived(
    DISPLAY_ORDER.map((key) => {
      const bundle = BUNDLES.find((b) => b.key === key)!;
      const permissions = available.filter(
        (p) => p !== '*' && bundleOf(p).key === key,
      );
      const count = permissions.filter((p) => has(p)).length;
      const isBaseline = permissions.every((p) => baseline.has(p));
      const isOn = count === permissions.length;
      // Can't be turned on when part of it is something you can't give
      const isLocked =
        !isOn && permissions.some((p) => !has(p) && !canTurnOn(p));
      return { ...bundle, permissions, count, isBaseline, isOn, isLocked };
    }).filter((bundle) => bundle.permissions.length > 0),
  );

  // What organization-grant returns for one person
  interface GrantList {
    isOwner: boolean;
    baseline: string[];
    available: string[];
    results: string[];
  }

  const heldFrom = (data: GrantList) =>
    new Set(data.isOwner ? ['*'] : [...data.baseline, ...data.results]);

  async function load() {
    isLoading = true;
    try {
      const query = new URLSearchParams({ organizationId, userId });
      const data = await apiRequest<GrantList>(`organization-grant?${query}`);
      const viewerId = (await apiRequest<ApiOne<{ id: string }>>('user/me'))
        .result.id;
      isSelf = viewerId === userId;
      if (isSelf) {
        viewerHeld = heldFrom(data);
      } else {
        const own = new URLSearchParams({ organizationId, userId: viewerId });
        viewerHeld = heldFrom(
          await apiRequest<GrantList>(`organization-grant?${own}`),
        );
      }
      available = data.available;
      baseline = new Set(data.baseline);
      saved = data.results;
      held = new Set(data.results);
      isOwner = data.isOwner;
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
      if (baseline.has(p)) continue;
      if (on) next.add(p);
      else next.delete(p);
    }
    held = next;
  }

  async function save() {
    isSaving = true;
    try {
      const data = await apiRequest<GrantList>('organization-grant', 'PUT', {
        organizationId,
        userId,
        permissions: [...held],
      });
      saved = data.results;
      held = new Set(data.results);
      toast.success('Success', { description: 'Permissions saved.' });
      onSaved?.();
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

{#if isLoading}
  <ListSkeleton />
{:else if !canManage}
  <p class="text-muted-foreground py-12 text-center">
    You can't see or change this person's permissions.
  </p>
{:else if isOwner}
  <p class="text-muted-foreground py-6">
    They own this organization, so they can do everything in it. Transfer
    ownership to change what they can do.
  </p>
{:else}
  {#if isSelf}
    <p class="text-muted-foreground mb-4 rounded-md border p-4 text-sm">
      You can't change your own permissions. Ask another admin.
    </p>
  {/if}
  <div class="space-y-3">
    <div class="flex items-center gap-3 rounded-md border p-4">
      <Switch
        id="permission-admin"
        checked={isAdmin}
        disabled={isSelf || !viewerIsAdmin}
        onCheckedChange={(on) => setAll(['*'], on)}
      />
      <Label for="permission-admin" class="flex flex-col items-start gap-1">
        <span>Admin</span>
        <span class="text-muted-foreground text-xs font-normal">
          Everything in this organization: configs, people, teams and
          permissions. Admins still only see integrations that are theirs or
          shared with a team they're on.
          {#if !isSelf && !viewerIsAdmin}
            Only an admin can change this.
          {/if}
        </span>
      </Label>
    </div>

    {#if !isAdmin}
      {#each bundles as bundle (bundle.key)}
        <div class="flex items-center gap-3 rounded-md border p-4">
          <Switch
            id={`bundle-${bundle.key}`}
            checked={bundle.isOn}
            disabled={isSelf || bundle.isBaseline || bundle.isLocked}
            onCheckedChange={(on) => setAll(bundle.permissions, on)}
          />
          <Label
            for={`bundle-${bundle.key}`}
            class="flex flex-col items-start gap-1"
          >
            <span>
              {bundle.label}
              {#if bundle.isBaseline}
                <span class="text-muted-foreground text-xs font-normal">
                  (everyone has this)
                </span>
              {:else if bundle.count > 0 && bundle.count < bundle.permissions.length}
                <span class="text-muted-foreground text-xs font-normal">
                  (some: {bundle.count} of {bundle.permissions.length})
                </span>
              {/if}
              {#if !isSelf && !bundle.isBaseline && bundle.isLocked}
                <span class="text-muted-foreground text-xs font-normal">
                  (you don't have all of this yourself)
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
                    checked={has(permission)}
                    disabled={isSelf ||
                      baseline.has(permission) ||
                      (!has(permission) && !canTurnOn(permission))}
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

  {#if !isSelf}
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
{/if}
