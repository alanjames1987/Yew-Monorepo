<script lang="ts">
  // Manage per-user search default config selections - one dropdown per config
  // type (embedding/rag/agent/rerank/citation). Each dropdown lists the
  // user's configs of that type plus "None", pre-selected from the stored
  // default, and auto-saves the single changed field via PATCH
  // /v1/user-setting. The search page reads these to pre-select its own
  // dropdowns (ticket JHSegjhM); resolution is entirely frontend-side.
  // Backend: GET/PATCH /v1/user-setting. Ticket Ju0Sn9jt. These are search
  // defaults only - which configs index an integration's content is set by
  // attaching configs to it, or by a config's Always Apply flag.
  //
  // With ?userId= an admin chooses someone else's configs (Trello 8rgMr2wW):
  // the configs they search with when they can't see configs themselves.

  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';

  import { Skeleton } from '$lib/components/ui/skeleton';
  import { Label } from '$lib/components/ui/label';
  import { Toaster } from '$lib/components/ui/sonner';
  import * as Card from '$lib/components/ui/card';
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
  } from '$lib/components/ui/select';
  import { push } from 'svelte-spa-router';
  import { ArrowLeft } from 'lucide-svelte';

  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';
  import { getRouteParam } from '$lib/url';
  import { apiRequest, readAll, type ApiOne } from '$lib/resource';
  import { currentUserId } from '$lib/current-user';
  import { canAny, loadPermissions } from '$lib/stores/permissions';
  import { UserOrganizations } from '$lib/organizations.svelte';
  import IconButton from '$lib/components/IconButton.svelte';

  // Types

  // Every config type shares enough shape to label it the same way.
  interface ConfigResult {
    id: string;
    name?: string | null;
    model?: string | null;
    provider?: string | null;
    organizationId?: string;
  }

  interface ConfigOption {
    id: string;
    label: string;
    organizationId?: string;
  }

  interface UserSetting {
    defaultSearchEmbeddingConfigId: string | null;
    defaultRagConfigId: string | null;
    defaultAgentConfigId: string | null;
    defaultRerankConfigId: string | null;
    defaultCitationConfigId: string | null;
  }

  // The dropdowns, in display order. `field` matches both the user_setting
  // column and the config endpoint list it draws its options from.
  const FIELDS = [
    {
      field: 'defaultSearchEmbeddingConfigId',
      endpoint: 'embedding-config',
      label: 'Embedding',
      description:
        'Vector search model a search uses when it doesn’t pick one. Doesn’t affect indexing.',
    },
    {
      field: 'defaultRagConfigId',
      endpoint: 'rag-config',
      label: 'Summary',
      description: 'Model used to summarize search results.',
    },
    {
      field: 'defaultAgentConfigId',
      endpoint: 'agent-config',
      label: 'Agent',
      description: 'Model and settings used for agent search.',
    },
    {
      field: 'defaultRerankConfigId',
      endpoint: 'rerank-config',
      label: 'Rerank',
      description: 'Cross-encoder that reorders results by relevance.',
    },
    {
      field: 'defaultCitationConfigId',
      endpoint: 'citation-config',
      label: 'Citation',
      description: 'Cross-encoder that scores which sources are cited.',
    },
  ] as const;

  type SettingField = (typeof FIELDS)[number]['field'];

  // Select needs a string value, so "clear the default" is a sentinel that
  // maps back to null on save. Config ids are uuids, never this.
  const NONE = '__none__';

  // State

  let isLoading = $state(true);
  // The viewer's organizations, only to label configs: a failed load just
  // leaves the names off
  const organizations = new UserOrganizations();

  // Someone else's settings, when an admin opened this with ?userId=
  let forUserId = $state<string | null>(null);
  let forUserName = $state('');
  let cannotEdit = $state(false);
  // Kinds of config this viewer can't list: shown as chosen by an admin
  let hidden = $state<Record<string, boolean>>({});
  let savingField = $state<SettingField | null>(null);

  let optionsByField = $state<Record<SettingField, ConfigOption[]>>({
    defaultSearchEmbeddingConfigId: [],
    defaultRagConfigId: [],
    defaultAgentConfigId: [],
    defaultRerankConfigId: [],
    defaultCitationConfigId: [],
  });

  let selected = $state<Record<SettingField, string>>({
    defaultSearchEmbeddingConfigId: NONE,
    defaultRagConfigId: NONE,
    defaultAgentConfigId: NONE,
    defaultRerankConfigId: NONE,
    defaultCitationConfigId: NONE,
  });

  // Helpers

  function toOption(c: ConfigResult): ConfigOption {
    return {
      id: c.id,
      label: c.name || c.model || c.provider || c.id,
      organizationId: c.organizationId,
    };
  }

  // With configs from more than one organization, the organization tells
  // same-named ones apart
  function optionLabel(option: ConfigOption): string {
    return organizations.label(option.label, option.organizationId);
  }

  function triggerLabel(field: SettingField): string {
    const value = selected[field];
    if (value === NONE) {
      return 'None';
    }
    const match = optionsByField[field].find((o) => o.id === value);
    return match ? optionLabel(match) : 'Unknown config';
  }

  function fieldLabel(field: SettingField): string {
    return FIELDS.find((f) => f.field === field)?.label ?? 'config';
  }

  // Data

  // null when this viewer can't list that kind of config
  async function fetchList(
    endpoint: string,
    organizationIds: Set<string> | null,
  ): Promise<ConfigOption[] | null> {
    const response = await authenticatedFetch(
      `${config.BACKEND_URL}/v1/${endpoint}?limit=100`,
      { method: 'GET', headers: { 'Content-Type': 'application/json' } },
    );
    // Picking one takes reading configs (Trello DEKKnFvr)
    const kind = endpoint.replace('-config', '');
    if (
      response.status === 403 ||
      !canAny(await loadPermissions(), [`${kind}Config.read`])
    ) {
      return null;
    }
    if (!response.ok) {
      throw new Error(`Failed to fetch ${endpoint}`);
    }
    const data = await response.json();
    // For someone else: only configs in organizations they're in, the only
    // ones they could use
    return (data.results as ConfigResult[])
      .filter(
        (c) =>
          !organizationIds ||
          !c.organizationId ||
          organizationIds.has(c.organizationId),
      )
      .map(toOption);
  }

  async function fetchSetting(): Promise<UserSetting> {
    const query = forUserId ? `?userId=${encodeURIComponent(forUserId)}` : '';
    const response = await authenticatedFetch(
      `${config.BACKEND_URL}/v1/user-setting${query}`,
      { method: 'GET', headers: { 'Content-Type': 'application/json' } },
    );
    if (response.status === 404 && forUserId) {
      cannotEdit = true;
      throw new Error("You can't change this person's settings");
    }
    if (!response.ok) {
      throw new Error('Failed to fetch user settings');
    }
    const data = await response.json();
    return data.result as UserSetting;
  }

  async function loadAll() {
    isLoading = true;
    try {
      const requested = getRouteParam('userId');
      const me = await currentUserId();
      forUserId = requested && requested !== me ? requested : null;

      let organizationIds: Set<string> | null = null;
      if (forUserId) {
        const [person, memberships] = await Promise.all([
          apiRequest<ApiOne<{ name: string; email: string }>>(
            `user/${forUserId}`,
          ).catch(() => null),
          readAll<{ organizationId: string }>('organization-user', {
            userId: forUserId,
          }).catch(() => []),
        ]);
        forUserName = person?.result?.name || person?.result?.email || '';
        organizationIds = new Set(memberships.map((m) => m.organizationId));
      }

      const setting = await fetchSetting();
      const [embedding, rag, agent, rerank, citation] = await Promise.all([
        fetchList('embedding-config', organizationIds),
        fetchList('rag-config', organizationIds),
        fetchList('agent-config', organizationIds),
        fetchList('rerank-config', organizationIds),
        fetchList('citation-config', organizationIds),
      ]);

      const lists = {
        defaultSearchEmbeddingConfigId: embedding,
        defaultRagConfigId: rag,
        defaultAgentConfigId: agent,
        defaultRerankConfigId: rerank,
        defaultCitationConfigId: citation,
      };
      hidden = Object.fromEntries(
        Object.entries(lists).map(([field, list]) => [field, list === null]),
      );
      optionsByField = {
        defaultSearchEmbeddingConfigId: embedding ?? [],
        defaultRagConfigId: rag ?? [],
        defaultAgentConfigId: agent ?? [],
        defaultRerankConfigId: rerank ?? [],
        defaultCitationConfigId: citation ?? [],
      };

      selected = {
        defaultSearchEmbeddingConfigId:
          setting.defaultSearchEmbeddingConfigId ?? NONE,
        defaultRagConfigId: setting.defaultRagConfigId ?? NONE,
        defaultAgentConfigId: setting.defaultAgentConfigId ?? NONE,
        defaultRerankConfigId: setting.defaultRerankConfigId ?? NONE,
        defaultCitationConfigId: setting.defaultCitationConfigId ?? NONE,
      };
    } catch (error) {
      console.error('Failed to load user settings:', error);
      if (!cannotEdit) {
        toast.error('Error', {
          description: 'Failed to load the settings. Please try again.',
        });
      }
    } finally {
      isLoading = false;
    }
  }

  // Auto-save a single changed dropdown. Optimistic: reflect the choice
  // immediately, revert it if the PATCH fails.
  async function save(field: SettingField, value: string) {
    const previous = selected[field];
    if (value === previous) {
      return;
    }

    selected = { ...selected, [field]: value };
    savingField = field;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-setting`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(forUserId ? { userId: forUserId } : {}),
            [field]: value === NONE ? null : value,
          }),
        },
      );

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        const message = Array.isArray(data?.message)
          ? data.message.join(', ')
          : data?.message;
        throw new Error(message || 'Failed to save setting');
      }

      toast.success('Saved', {
        description: `Search default ${fieldLabel(field)} config updated.`,
      });
    } catch (error) {
      console.error('Failed to save user setting:', error);
      selected = { ...selected, [field]: previous };
      toast.error('Error', {
        description:
          error instanceof Error
            ? error.message
            : 'Failed to save. Please try again.',
      });
    } finally {
      savingField = null;
    }
  }

  // lifecycle

  onMount(() => {
    loadAll();
    organizations.load({ quiet: true });
  });
</script>

<Toaster />

<div class="bg-background min-h-screen">
  <div class="text-foreground mx-auto max-w-4xl p-6">
    <!-- Header -->
    {#if forUserId}
      <IconButton
        label="Back"
        class="mb-6"
        onclick={() =>
          window.history.length > 1 ? history.back() : push('/organization')}
      >
        <ArrowLeft class="h-4 w-4" />
      </IconButton>
    {/if}
    <header class="mb-8">
      <h1 class="text-3xl font-bold tracking-tight md:text-4xl">
        {forUserId ? `Settings for ${forUserName || 'Someone'}` : 'Settings'}
      </h1>
      <p class="text-muted-foreground mt-2">
        {forUserId
          ? "The configs they search with. If they can't see configs themselves, their searches, summaries and agents always use these."
          : 'Manage your account preferences.'}
      </p>
    </header>

    <section class="mb-4">
      <h2 class="text-xl font-semibold tracking-tight">Search Defaults</h2>
      <p class="text-muted-foreground mt-1 text-sm">
        Pick the default config used for each stage of search. These pre-select
        the dropdowns on the search page; you can still override them per
        search. Choose “None” to leave a stage without a default. They only
        affect searching: to choose which configs index an integration’s
        content, attach configs to it, or turn on Always Apply on an embedding
        config.
      </p>
    </section>

    {#if cannotEdit}
      <Card.Root>
        <Card.Content class="text-muted-foreground p-8 text-center">
          You can't see or change this person's settings.
        </Card.Content>
      </Card.Root>
    {:else if isLoading}
      <div class="space-y-4">
        {#each Array(5) as _}
          <Skeleton class="h-16 w-full rounded-lg" />
        {/each}
      </div>
    {:else}
      <Card.Root>
        <Card.Content class="divide-border/60 divide-y p-0">
          {#each FIELDS as f (f.field)}
            <div
              class="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
            >
              <div class="min-w-0 sm:flex-1">
                <Label class="text-base" for={`select-${f.field}`}>
                  {f.label}
                </Label>
                <p class="text-muted-foreground mt-0.5 text-sm">
                  {f.description}
                </p>
              </div>
              <div class="sm:w-72 sm:shrink-0">
                {#if hidden[f.field]}
                  <p
                    class="text-muted-foreground text-sm"
                    data-testid={`chosen-by-admin-${f.field}`}
                  >
                    {selected[f.field] === NONE
                      ? 'None'
                      : 'Chosen by your admin'}
                  </p>
                {:else}
                  <Select
                    type="single"
                    value={selected[f.field]}
                    onValueChange={(v) => save(f.field, v)}
                    disabled={savingField === f.field}
                  >
                    <SelectTrigger id={`select-${f.field}`} class="w-full">
                      {triggerLabel(f.field)}
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE} label="None" />
                      {#each optionsByField[f.field] as option (option.id)}
                        <SelectItem
                          value={option.id}
                          label={optionLabel(option)}
                        />
                      {/each}
                    </SelectContent>
                  </Select>
                {/if}
              </div>
            </div>
          {/each}
        </Card.Content>
      </Card.Root>
    {/if}
  </div>
</div>
