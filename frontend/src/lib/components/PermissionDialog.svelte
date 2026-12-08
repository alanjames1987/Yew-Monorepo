<script lang="ts">
  // One person's permissions in one organization or on one team: a grid of
  // three-state cells (nothing, their own, their own and others'), and a
  // live preview of whose things that lets them reach. Only people holding
  // `*` can open it for now, and they can give anything (Trello 8rgMr2wW).
  import { toast } from 'svelte-sonner';
  import { ChevronDown, ChevronRight, TriangleAlert } from 'lucide-svelte';

  import { apiRequest } from '$lib/resource';
  import { Button } from '$lib/components/ui/button';
  import { Switch } from '$lib/components/ui/switch';
  import { Label } from '$lib/components/ui/label';
  import * as Dialog from '$lib/components/ui/dialog';

  interface PersonReach {
    key: string;
    label: string;
    userIds: string[];
  }

  interface OrganizationReach {
    key: string;
    label: string;
    canRead: boolean;
    canUpdate: boolean;
  }

  let {
    open,
    organizationId,
    teamId,
    placeName,
    userId,
    personName,
    isOwner,
    initial,
    available,
    names,
    onClose,
    onSaved,
  }: {
    open: boolean;
    organizationId: string;
    teamId?: string;
    // "Home" or "the Kids team"
    placeName: string;
    userId: string;
    personName: string;
    isOwner: boolean;
    // Their permissions in this place now
    initial: string[];
    // Every permission that can be granted
    available: string[];
    // userId -> name, for the preview
    names: Record<string, string>;
    onClose: () => void;
    onSaved: () => void;
  } = $props();

  // What each section holds, in order. Anything not named lands in Other.
  const SECTIONS: {
    label: string;
    note?: string;
    resources: string[];
    collapsed?: boolean;
  }[] = [
    {
      label: 'Integrations',
      resources: [
        'userIntegration',
        'userIntegrationContent',
        'userIntegrationContentTask',
        'userIntegrationEmbeddingConfig',
        'integrationConfig',
      ],
    },
    {
      label: 'Search',
      resources: ['search', 'searchQuery', 'ragOutput', 'agentOutput'],
    },
    {
      label: 'Configs',
      note: 'Shared by the whole organization, so there is no "others\'".',
      resources: [
        'embeddingConfig',
        'ragConfig',
        'agentConfig',
        'rerankConfig',
        'citationConfig',
      ],
    },
    {
      label: 'Account',
      collapsed: true,
      resources: [
        'user',
        'apiKey',
        'userSession',
        'oauthClient',
        'oauthConsent',
        'oauthAccessToken',
        'oauthRefreshToken',
      ],
    },
    {
      label: 'Organization',
      collapsed: true,
      resources: [
        'organization',
        'organizationUser',
        'team',
        'teamUser',
        'grant',
      ],
    },
  ];

  const RESOURCE_LABELS: Record<string, string> = {
    userIntegration: 'Integrations',
    userIntegrationContent: 'Synced content',
    userIntegrationContentTask: 'Sync tasks',
    userIntegrationEmbeddingConfig: 'Integration embeddings',
    integrationConfig: 'Integration settings',
    search: 'Search',
    searchQuery: 'Search history',
    ragOutput: 'Saved summaries',
    agentOutput: 'Saved agent answers',
    embeddingConfig: 'Embedding',
    ragConfig: 'Summary',
    agentConfig: 'Agent',
    rerankConfig: 'Rerank',
    citationConfig: 'Citation',
    user: 'Users',
    apiKey: 'API keys',
    userSession: 'Sessions',
    oauthClient: 'OAuth clients',
    oauthConsent: 'OAuth consents',
    oauthAccessToken: 'OAuth access tokens',
    oauthRefreshToken: 'OAuth refresh tokens',
    organization: 'Organization',
    organizationUser: 'Members',
    team: 'Teams',
    teamUser: 'Team members',
    grant: 'Permissions',
  };

  const ACTION_LABELS: Record<string, string> = {
    readMany: 'List',
    readOne: 'Open',
    createOne: 'Create',
    updateOne: 'Edit',
    deleteOne: 'Delete',
    updateMany: 'Change',
    sync: 'Sync',
    results: 'Results',
    rag: 'Summary',
    agent: 'Agent',
  };

  // resource -> action -> whether an `.others` form exists
  const catalog = $derived.by(() => {
    const byResource = new Map<string, Map<string, boolean>>();
    for (const name of available) {
      if (name === '*') continue;
      const [resource, action, others] = name.split('.');
      const actions = byResource.get(resource) ?? new Map<string, boolean>();
      actions.set(
        action,
        (actions.get(action) ?? false) || others === 'others',
      );
      byResource.set(resource, actions);
    }
    return byResource;
  });

  const sections = $derived.by(() => {
    const named = new Set(SECTIONS.flatMap((section) => section.resources));
    const other = [...catalog.keys()].filter((r) => !named.has(r));
    return [
      ...SECTIONS,
      ...(other.length
        ? [{ label: 'Other', resources: other, collapsed: true }]
        : []),
    ]
      .map((section) => {
        const resources = section.resources.filter((r) => catalog.has(r));
        const actions: string[] = [];
        for (const resource of resources) {
          for (const action of catalog.get(resource)!.keys()) {
            if (!actions.includes(action)) actions.push(action);
          }
        }
        return { ...section, resources, actions };
      })
      .filter((section) => section.resources.length > 0);
  });

  let selected = $state<Set<string>>(new Set());
  let expanded = $state<Set<string>>(new Set());
  let showNames = $state(false);
  let isSaving = $state(false);
  let reach = $state<{
    people: PersonReach[];
    organization: OrganizationReach[];
  } | null>(null);
  let isPreviewing = $state(false);

  // Reset whenever the dialog opens for someone
  $effect(() => {
    if (open) {
      selected = new Set(initial);
      expanded = new Set(
        SECTIONS.filter((s) => !s.collapsed).map((s) => s.label),
      );
      reach = null;
    }
  });

  const hasStar = $derived(selected.has('*'));
  const readOnly = $derived(isOwner && !teamId);

  // 0 nothing, 1 own, 2 own and others'
  function stateOf(resource: string, action: string): number {
    const name = `${resource}.${action}`;
    if (hasStar || selected.has(`${name}.others`)) return 2;
    return selected.has(name) ? 1 : 0;
  }

  function cycle(resource: string, action: string) {
    if (readOnly || hasStar) return;
    const name = `${resource}.${action}`;
    const canOthers = catalog.get(resource)?.get(action) ?? false;
    const next = (stateOf(resource, action) + 1) % (canOthers ? 3 : 2);
    const updated = new Set(selected);
    updated.delete(name);
    updated.delete(`${name}.others`);
    if (next >= 1) updated.add(name);
    if (next === 2) updated.add(`${name}.others`);
    selected = updated;
  }

  // Turn a whole row on as far as it goes, or off if it's already fully on
  function toggleRow(resource: string) {
    if (readOnly || hasStar) return;
    const actions = [...(catalog.get(resource)?.entries() ?? [])];
    const full = actions.every(
      ([action, others]) => stateOf(resource, action) === (others ? 2 : 1),
    );
    const updated = new Set(selected);
    for (const [action, others] of actions) {
      const name = `${resource}.${action}`;
      updated.delete(name);
      updated.delete(`${name}.others`);
      if (!full) {
        updated.add(name);
        if (others) updated.add(`${name}.others`);
      }
    }
    selected = updated;
  }

  function setStar(on: boolean) {
    const updated = new Set(selected);
    if (on) updated.add('*');
    else updated.delete('*');
    selected = updated;
  }

  function toggleSection(label: string) {
    const updated = new Set(expanded);
    if (updated.has(label)) updated.delete(label);
    else updated.add(label);
    expanded = updated;
  }

  const added = $derived([...selected].filter((p) => !initial.includes(p)));
  const removed = $derived(initial.filter((p) => !selected.has(p)));

  const place = $derived<Record<string, string>>(
    teamId ? { teamId } : { organizationId },
  );

  // Preview after each change, a moment after the last click
  let previewTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    if (!open) return;
    const permissions = [...selected];
    clearTimeout(previewTimer);
    previewTimer = setTimeout(async () => {
      isPreviewing = true;
      try {
        reach = await apiRequest('grant/preview', 'POST', {
          ...place,
          userId,
          permissions,
        });
      } catch (error) {
        console.error(error);
      } finally {
        isPreviewing = false;
      }
    }, 250);
  });

  function namesOf(ids: string[]): string {
    if (ids.length === 0) return 'Nobody';
    return ids
      .map((id) => (id === userId ? `${personName} (own)` : (names[id] ?? id)))
      .join(', ');
  }

  // Combinations that probably don't do what was meant
  const warnings = $derived.by(() => {
    if (!reach) return [];
    const people = Object.fromEntries(reach.people.map((p) => [p.key, p]));
    const org = Object.fromEntries(reach.organization.map((o) => [o.key, o]));
    const result: string[] = [];
    if (people.search?.userIds.length && !org.embeddingConfig?.canRead) {
      result.push(
        "Can search, but can't use any embedding config, so searches can't use one.",
      );
    }
    const integrations = people.userIntegration?.userIds ?? [];
    const content = new Set(people.userIntegrationContent?.userIds ?? []);
    const unreadable = integrations.filter((id) => !content.has(id));
    if (unreadable.length) {
      result.push(
        `Sees ${namesOf(unreadable)}'s integrations but can't open their synced content.`,
      );
    }
    const searchable = new Set(people.search?.userIds ?? []);
    const unsearched = [...content].filter((id) => !searchable.has(id));
    if (unsearched.length) {
      result.push(
        `Can open ${namesOf(unsearched)}'s content but can't search it.`,
      );
    }
    return result;
  });

  async function save() {
    isSaving = true;
    try {
      await apiRequest('grant', 'PUT', {
        ...place,
        userId,
        permissions: [...selected],
      });
      toast.success('Success', {
        description: `Saved ${personName}'s permissions.`,
      });
      onSaved();
    } catch (error) {
      console.error(error);
      toast.error('Error', {
        description: error instanceof Error ? error.message : String(error),
      });
    } finally {
      isSaving = false;
    }
  }

  const CELL_TEXT = ['—', 'Own', "Own + others'"];
</script>

<Dialog.Root
  {open}
  onOpenChange={(value) => {
    if (!value) onClose();
  }}
>
  <Dialog.Content
    class="flex max-h-[90vh] flex-col gap-4 sm:max-w-6xl"
    data-testid="permission-dialog"
  >
    <Dialog.Header>
      <Dialog.Title>{personName}'s Permissions in {placeName}</Dialog.Title>
      <Dialog.Description>
        {#if teamId}
          Given on this team, so "others'" means the people on this team.
        {:else}
          Given on the organization, so "others'" means everyone in it.
        {/if}
        Click a cell to cycle through nothing, their own, and their own plus others'.
      </Dialog.Description>
    </Dialog.Header>

    <div
      class="grid min-h-0 flex-1 gap-6 overflow-hidden md:grid-cols-[1fr_18rem]"
    >
      <!-- The grid -->
      <div class="min-h-0 space-y-4 overflow-y-auto pr-2">
        {#if readOnly}
          <p class="bg-muted rounded-md p-3 text-sm">
            {personName} owns this organization, so they always have everything (<code
              >*</code
            >). That can't be changed here.
          </p>
        {:else}
          <div class="flex items-center gap-3 rounded-md border p-3">
            <Switch
              id="permission-star"
              checked={hasStar}
              onCheckedChange={setStar}
            />
            <Label
              for="permission-star"
              class="flex flex-col items-start gap-1"
            >
              <span>Everything (<code>*</code>)</span>
              <span class="text-muted-foreground text-xs font-normal">
                Every permission, including every "others'". Overrides the grid.
              </span>
            </Label>
          </div>
        {/if}

        {#each sections as section (section.label)}
          <section>
            <button
              type="button"
              class="flex w-full items-center gap-1 py-1 text-left text-sm font-semibold tracking-wide uppercase"
              onclick={() => toggleSection(section.label)}
            >
              {#if expanded.has(section.label)}
                <ChevronDown class="h-4 w-4" />
              {:else}
                <ChevronRight class="h-4 w-4" />
              {/if}
              {section.label}
            </button>
            {#if expanded.has(section.label)}
              {#if section.note}
                <p class="text-muted-foreground mb-2 text-xs">{section.note}</p>
              {/if}
              <div class="overflow-x-auto">
                <table class="w-full table-fixed text-sm">
                  <thead>
                    <tr class="text-muted-foreground text-xs">
                      <th class="w-44 py-1 pr-2 text-left font-normal"></th>
                      {#each section.actions as action (action)}
                        <th class="px-1 py-1 text-center font-normal">
                          {ACTION_LABELS[action] ?? action}
                        </th>
                      {/each}
                    </tr>
                  </thead>
                  <tbody>
                    {#each section.resources as resource (resource)}
                      <tr class="border-border border-t">
                        <td class="py-1 pr-2">
                          <button
                            type="button"
                            class="text-left hover:underline disabled:no-underline"
                            disabled={readOnly || hasStar}
                            title="Turn the whole row on or off"
                            onclick={() => toggleRow(resource)}
                          >
                            {RESOURCE_LABELS[resource] ?? resource}
                          </button>
                        </td>
                        {#each section.actions as action (action)}
                          {@const exists = catalog.get(resource)?.has(action)}
                          {@const state = exists
                            ? stateOf(resource, action)
                            : 0}
                          <td class="px-1 py-1 text-center">
                            {#if exists}
                              <button
                                type="button"
                                data-testid={`cell-${resource}.${action}`}
                                data-state={state}
                                disabled={readOnly || hasStar}
                                onclick={() => cycle(resource, action)}
                                class={[
                                  'w-full rounded border px-1.5 py-1 text-xs whitespace-nowrap transition-colors disabled:cursor-not-allowed',
                                  state === 0 &&
                                    'text-muted-foreground hover:bg-accent',
                                  state === 1 &&
                                    'border-primary/40 bg-primary/15 hover:bg-primary/25',
                                  state === 2 &&
                                    'bg-primary text-primary-foreground hover:bg-primary/90',
                                ]}
                              >
                                {state === 1 &&
                                !catalog.get(resource)?.get(action)
                                  ? 'On'
                                  : CELL_TEXT[state]}
                              </button>
                              {#if showNames && state > 0}
                                <div
                                  class="text-muted-foreground mt-0.5 font-mono text-[10px] leading-tight break-all"
                                >
                                  {resource}.{action}{state === 2
                                    ? '.others'
                                    : ''}
                                </div>
                              {/if}
                            {/if}
                          </td>
                        {/each}
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>
            {/if}
          </section>
        {/each}

        <div class="flex items-center gap-2 pt-2">
          <Switch
            id="permission-names"
            checked={showNames}
            onCheckedChange={(value) => (showNames = value)}
          />
          <Label for="permission-names" class="text-sm font-normal">
            Show permission names
          </Label>
        </div>
      </div>

      <!-- What they can reach -->
      <aside
        class="bg-muted/40 min-h-0 overflow-y-auto rounded-md border p-4 text-sm"
        data-testid="permission-reach"
      >
        <h3 class="mb-3 font-semibold">
          What {personName} Can Reach
          {#if isPreviewing}
            <span class="text-muted-foreground text-xs font-normal">
              updating…</span
            >
          {/if}
        </h3>
        {#if reach}
          {#each warnings as warning (warning)}
            <p
              class="mb-3 flex gap-2 rounded-md bg-yellow-100 p-2 text-xs text-yellow-900 dark:bg-yellow-900/30 dark:text-yellow-200"
            >
              <TriangleAlert class="h-4 w-4 shrink-0" />
              {warning}
            </p>
          {/each}
          <dl class="space-y-2">
            {#each reach.people as item (item.key)}
              <div>
                <dt class="text-muted-foreground text-xs">{item.label}</dt>
                <dd data-testid={`reach-${item.key}`}>
                  {namesOf(item.userIds)}
                </dd>
              </div>
            {/each}
          </dl>
          <h4 class="text-muted-foreground mt-4 mb-1 text-xs uppercase">
            Configs in this organization
          </h4>
          <dl class="space-y-1">
            {#each reach.organization as item (item.key)}
              <div class="flex justify-between gap-2">
                <dt>{item.label}</dt>
                <dd class="text-muted-foreground">
                  {item.canUpdate
                    ? 'Use and edit'
                    : item.canRead
                      ? 'Use'
                      : 'None'}
                </dd>
              </div>
            {/each}
          </dl>
          <p class="text-muted-foreground mt-4 text-xs">
            Includes what they get from every other organization and team
            they're in, not just these permissions.
          </p>
        {:else}
          <p class="text-muted-foreground">Working it out…</p>
        {/if}
      </aside>
    </div>

    <Dialog.Footer class="items-center gap-2 sm:justify-between">
      <p class="text-muted-foreground text-sm">
        {#if added.length || removed.length}
          {added.length} added, {removed.length} removed
        {:else}
          No changes
        {/if}
      </p>
      <div class="flex gap-2">
        <Button variant="outline" onclick={onClose}>Close</Button>
        {#if !readOnly}
          <Button
            onclick={save}
            disabled={isSaving || (!added.length && !removed.length)}
          >
            {isSaving ? 'Saving...' : 'Save'}
          </Button>
        {/if}
      </div>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
