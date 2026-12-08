<script lang="ts">
  // The configs a team searches with (Trello 8rgMr2wW). People on the team
  // who can't see configs search, summarize and ask agents with these.
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';

  import { apiRequest, readAll } from '$lib/resource';
  import { Button } from '$lib/components/ui/button';
  import { Label } from '$lib/components/ui/label';
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
  } from '$lib/components/ui/select';
  import ListSkeleton from '$lib/components/ListSkeleton.svelte';

  interface ConfigOption {
    id: string;
    name: string | null;
    model?: string | null;
  }

  const KINDS = [
    {
      field: 'embeddingConfigId',
      resource: 'embedding-config',
      label: 'Vector Search',
      none: 'No vector search',
    },
    {
      field: 'rerankConfigId',
      resource: 'rerank-config',
      label: 'Rerank',
      none: 'No rerank',
    },
    {
      field: 'ragConfigId',
      resource: 'rag-config',
      label: 'Summary',
      none: 'No summary',
    },
    {
      field: 'agentConfigId',
      resource: 'agent-config',
      label: 'Agent',
      none: 'No agent',
    },
    {
      field: 'citationConfigId',
      resource: 'citation-config',
      label: 'Citations',
      none: 'No citations',
    },
  ] as const;
  type Field = (typeof KINDS)[number]['field'];

  let { teamId }: { teamId: string } = $props();

  let options = $state<Record<string, ConfigOption[]>>({});
  let saved = $state<Record<Field, string | null> | null>(null);
  let chosen = $state<Record<string, string>>({});
  let isLoading = $state(true);
  let canManage = $state(true);
  let isSaving = $state(false);

  const isDirty = $derived(
    !!saved && KINDS.some((k) => (saved![k.field] ?? '') !== chosen[k.field]),
  );

  function labelOf(option: ConfigOption | undefined) {
    return option?.name || option?.model || 'Unnamed config';
  }

  async function load() {
    isLoading = true;
    try {
      const result = (await apiRequest(`team-config?teamId=${teamId}`)).result;
      const lists = await Promise.all(
        KINDS.map((k) => readAll<ConfigOption>(k.resource).catch(() => [])),
      );
      options = Object.fromEntries(KINDS.map((k, i) => [k.field, lists[i]]));
      saved = result;
      chosen = Object.fromEntries(
        KINDS.map((k) => [k.field, result[k.field] ?? '']),
      );
      canManage = true;
    } catch {
      canManage = false;
    } finally {
      isLoading = false;
    }
  }

  async function save() {
    isSaving = true;
    try {
      const body: Record<string, string | null> = { teamId };
      for (const k of KINDS) body[k.field] = chosen[k.field] || null;
      const result = (await apiRequest('team-config', 'PUT', body)).result;
      saved = result;
      toast.success('Success', { description: 'Configs saved.' });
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
  <h2 class="text-xl font-semibold">Configs</h2>
  <p class="text-muted-foreground mt-2">
    What this team searches with. People on it who can't see configs (the "See
    and choose configs" permission) search, summarize and ask agents with these,
    without seeing them. People who can see configs choose their own.
  </p>
</header>

{#if isLoading}
  <ListSkeleton />
{:else if !canManage}
  <p class="text-muted-foreground py-12 text-center">
    You can't see or change this team's configs.
  </p>
{:else}
  <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
    {#each KINDS as kind (kind.field)}
      {@const list = options[kind.field] ?? []}
      <div class="space-y-1.5">
        <Label for={`team-config-${kind.field}`}>{kind.label}</Label>
        <Select
          type="single"
          value={chosen[kind.field]}
          onValueChange={(value) =>
            (chosen = { ...chosen, [kind.field]: value })}
        >
          <SelectTrigger id={`team-config-${kind.field}`} class="w-full">
            {chosen[kind.field]
              ? labelOf(list.find((c) => c.id === chosen[kind.field]))
              : kind.none}
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="" label={kind.none} />
            {#each list as option (option.id)}
              <SelectItem value={option.id} label={labelOf(option)} />
            {/each}
          </SelectContent>
        </Select>
      </div>
    {/each}
  </div>

  <div class="mt-6 flex justify-end gap-2">
    <Button
      variant="outline"
      disabled={!isDirty || isSaving}
      onclick={() =>
        (chosen = Object.fromEntries(
          KINDS.map((k) => [k.field, saved?.[k.field] ?? '']),
        ))}>Undo</Button
    >
    <Button disabled={!isDirty || isSaving} onclick={save}>
      {isSaving ? 'Saving...' : 'Save'}
    </Button>
  </div>
{/if}
