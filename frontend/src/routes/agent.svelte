<script lang="ts">
  import { Send } from 'lucide-svelte';

  import { Input } from '$lib/components/ui/input';
  import { Button } from '$lib/components/ui/button';
  import { Label } from '$lib/components/ui/label';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
  } from '$lib/components/ui/select';
  import AgentTrace from '$lib/components/AgentTrace.svelte';
  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';

  // Same layout language as search.svelte - centered input before the
  // first run, top-aligned input plus a muted output card after. See
  // Trello card JQhJvYGC. Still the same single-config agent harness
  // underneath (see Trello card uiO3yWuw for that design history), just
  // no longer visually a throwaway test page.

  interface AgentConfigOption {
    id: string;
    name: string | null;
    config: Record<string, any>;
  }

  interface EmbeddingConfigOption {
    id: string;
    name: string | null;
    config: Record<string, any>;
  }

  interface UserIntegrationOption {
    id: string;
    integrationDomain: string;
  }

  interface IntegrationManifest {
    domain: string;
    name: string;
  }

  // Mirrors agent/src/types.ts's AgentStreamEvent - duplicated, not
  // imported, same as everywhere else this wire contract is documented.
  // A tool call always arrives as an "action" (short human phrase)
  // immediately followed by a "query" (the real tool name + full args) -
  // see AgentTrace.svelte, which renders this exact shape.
  interface AgentThoughtEvent {
    type: 'thought';
    requestId: string;
    timestamp: string;
    step: number;
    thought: string;
  }

  interface AgentActionEvent {
    type: 'action';
    requestId: string;
    timestamp: string;
    step: number;
    action: string;
  }

  interface AgentQueryEvent {
    type: 'query';
    requestId: string;
    timestamp: string;
    step: number;
    query: Record<string, any>;
  }

  interface AgentCompletionEvent {
    type: 'completion';
    requestId: string;
    timestamp: string;
    outcome: 'answered' | 'max_steps_exceeded' | 'error';
    answer: string;
    stepsUsed: number;
    errorDetail?: string;
  }

  type AgentStreamEvent =
    | AgentThoughtEvent
    | AgentActionEvent
    | AgentQueryEvent
    | AgentCompletionEvent;

  let query = $state('');
  let agentConfigs = $state<AgentConfigOption[]>([]);
  let selectedAgentConfigId = $state('');
  let embeddingConfigs = $state<EmbeddingConfigOption[]>([]);
  let selectedEmbeddingConfigId = $state('');
  let userIntegrations = $state<UserIntegrationOption[]>([]);
  let selectedUserIntegrationId = $state('');
  let integrationCatalog = $state<Record<string, { name: string }>>({});
  let agentEvents = $state<AgentStreamEvent[]>([]);
  let isRunning = $state(false);
  let hasRun = $state(false);
  let eventSource: EventSource | null = null;

  function configLabel(c: AgentConfigOption | EmbeddingConfigOption): string {
    return c.name || c.config?.model || 'Unnamed config';
  }

  function integrationLabel(ui: UserIntegrationOption): string {
    return (
      integrationCatalog[ui.integrationDomain]?.name || ui.integrationDomain
    );
  }

  async function fetchFilterOptions() {
    const [agentConfigsRes, embeddingConfigsRes, userIntegrationsRes] =
      await Promise.all([
        authenticatedFetch(`${config.BACKEND_URL}/v1/agent-config?limit=100`, {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        }),
        authenticatedFetch(
          `${config.BACKEND_URL}/v1/embedding-config?limit=100`,
          { method: 'GET', headers: { 'Content-Type': 'application/json' } },
        ),
        authenticatedFetch(
          `${config.BACKEND_URL}/v1/user-integration?limit=100`,
          { method: 'GET', headers: { 'Content-Type': 'application/json' } },
        ),
      ]);

    if (agentConfigsRes.ok) {
      const data = await agentConfigsRes.json();
      agentConfigs = data.results;
      if (!selectedAgentConfigId && agentConfigs.length > 0) {
        selectedAgentConfigId = agentConfigs[0].id;
      }
    }

    if (embeddingConfigsRes.ok) {
      const data = await embeddingConfigsRes.json();
      embeddingConfigs = data.results;
      if (!selectedEmbeddingConfigId && embeddingConfigs.length > 0) {
        selectedEmbeddingConfigId = embeddingConfigs[0].id;
      }
    }

    if (userIntegrationsRes.ok) {
      const data = await userIntegrationsRes.json();
      userIntegrations = data.results;
    }

    // Integration catalog (display name per domain) - same pattern as
    // search.svelte, fetched independent of which integrations the user
    // has connected.
    const catalogRes = await authenticatedFetch(
      `${config.BACKEND_URL}/v1/integration?limit=100`,
      { method: 'GET', headers: { 'Content-Type': 'application/json' } },
    );
    if (catalogRes.ok) {
      const data = await catalogRes.json();
      const manifests: IntegrationManifest[] = data.results;
      const catalog: Record<string, { name: string }> = {};
      manifests.forEach((m) => {
        catalog[m.domain] = { name: m.name };
      });
      integrationCatalog = catalog;
    }
  }

  function handleRun() {
    if (!query.trim() || !selectedAgentConfigId || isRunning) return;

    eventSource?.close();
    agentEvents = [];
    isRunning = true;
    hasRun = true;

    const params = new URLSearchParams({
      q: query,
      agentConfigId: selectedAgentConfigId,
    });
    if (selectedEmbeddingConfigId) {
      params.set('embeddingConfigId', selectedEmbeddingConfigId);
    }
    if (selectedUserIntegrationId) {
      params.set('inUserIntegrationIds', selectedUserIntegrationId);
    }

    eventSource = new EventSource(
      `${config.BACKEND_URL}/v1/search/agent?${params.toString()}`,
      { withCredentials: true },
    );

    eventSource.onmessage = (raw) => {
      const event: AgentStreamEvent = JSON.parse(raw.data);

      agentEvents = [...agentEvents, event];

      if (event.type === 'completion') {
        // Always close on completion - an EventSource left open
        // auto-reconnects on any later disconnect, which would silently
        // resubmit this exact query. See Trello card bLI54IgH for the
        // broader (deferred) version of this concern.
        eventSource?.close();
        isRunning = false;
      }
    };

    eventSource.onerror = () => {
      agentEvents = [
        ...agentEvents,
        {
          type: 'completion',
          requestId: '',
          timestamp: new Date().toISOString(),
          outcome: 'error',
          answer: 'Connection error.',
          stepsUsed: 0,
        },
      ];
      eventSource?.close();
      isRunning = false;
    };
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter') handleRun();
  }

  fetchFilterOptions();
</script>

{#snippet configSelects()}
  {#if agentConfigs.length > 0}
    <div class="flex flex-col gap-1">
      <Label class="text-muted-foreground text-xs font-normal"
        >Agent model</Label
      >
      <Select
        type="single"
        value={selectedAgentConfigId}
        onValueChange={(v) => (selectedAgentConfigId = v)}
      >
        <SelectTrigger class="w-56" aria-label="Agent config">
          {agentConfigs.find((c) => c.id === selectedAgentConfigId)
            ? configLabel(
                agentConfigs.find((c) => c.id === selectedAgentConfigId)!,
              )
            : 'Agent config'}
        </SelectTrigger>
        <SelectContent>
          {#each agentConfigs as c}
            <SelectItem value={c.id} label={configLabel(c)} />
          {/each}
        </SelectContent>
      </Select>
    </div>
  {/if}

  {#if embeddingConfigs.length > 0}
    <div class="flex flex-col gap-1">
      <Label class="text-muted-foreground text-xs font-normal"
        >Embedding model</Label
      >
      <Select
        type="single"
        value={selectedEmbeddingConfigId}
        onValueChange={(v) => (selectedEmbeddingConfigId = v)}
      >
        <SelectTrigger class="w-56" aria-label="Embedding config">
          {embeddingConfigs.find((c) => c.id === selectedEmbeddingConfigId)
            ? configLabel(
                embeddingConfigs.find(
                  (c) => c.id === selectedEmbeddingConfigId,
                )!,
              )
            : 'Embedding config (optional)'}
        </SelectTrigger>
        <SelectContent>
          {#each embeddingConfigs as c}
            <SelectItem value={c.id} label={configLabel(c)} />
          {/each}
        </SelectContent>
      </Select>
    </div>
  {/if}

  {#if userIntegrations.length > 0}
    <div class="flex flex-col gap-1">
      <Label class="text-muted-foreground text-xs font-normal"
        >Integrations</Label
      >
      <Select
        type="single"
        value={selectedUserIntegrationId}
        onValueChange={(v) => (selectedUserIntegrationId = v)}
      >
        <SelectTrigger class="w-56" aria-label="Integration scope">
          {userIntegrations.find((ui) => ui.id === selectedUserIntegrationId)
            ? integrationLabel(
                userIntegrations.find(
                  (ui) => ui.id === selectedUserIntegrationId,
                )!,
              )
            : 'All integrations'}
        </SelectTrigger>
        <SelectContent>
          {#each userIntegrations as ui}
            <SelectItem value={ui.id} label={integrationLabel(ui)} />
          {/each}
        </SelectContent>
      </Select>
    </div>
  {/if}
{/snippet}

<div class="bg-background min-h-screen">
  {#if !hasRun}
    <!-- Initial State: Centered Query -->
    <div class="flex min-h-screen items-center justify-center px-4">
      <div class="w-full max-w-2xl">
        <div class="flex gap-0">
          <Input
            bind:value={query}
            onkeydown={handleKeydown}
            placeholder="Ask the agent a question..."
            aria-label="Agent query"
            disabled={isRunning}
            class="flex-1 rounded-r-none border-r-0"
          />
          <Button
            onclick={handleRun}
            disabled={isRunning || !selectedAgentConfigId}
            aria-label="Run"
            class="rounded-l-none px-6"
          >
            <Send />
          </Button>
        </div>

        <div class="mt-2 flex flex-wrap justify-center gap-2">
          {@render configSelects()}
        </div>
      </div>
    </div>
  {:else}
    <!-- Ran State: Top Query + Output -->
    <div class="text-foreground mx-auto max-w-4xl p-6">
      <div class="mb-2 flex gap-0">
        <Input
          bind:value={query}
          onkeydown={handleKeydown}
          placeholder="Ask the agent a question..."
          aria-label="Agent query"
          disabled={isRunning}
          class="flex-1 rounded-r-none border-r-0"
        />
        <Button
          onclick={handleRun}
          disabled={isRunning || !selectedAgentConfigId}
          aria-label="Run"
          class="rounded-l-none px-6"
        >
          <Send />
        </Button>
      </div>

      <div class="mb-4 flex flex-wrap gap-2">
        {@render configSelects()}
      </div>

      {#if isRunning && agentEvents.length === 0}
        <div
          class="bg-muted mb-6 rounded-lg p-4"
          aria-busy="true"
          aria-live="polite"
        >
          <div class="space-y-2">
            <Skeleton class="h-4 w-full" />
            <Skeleton class="h-4 w-5/6" />
            <Skeleton class="h-4 w-2/3" />
          </div>
        </div>
      {:else if agentEvents.length > 0}
        <div class="bg-muted mb-6 rounded-lg p-4" aria-live="polite">
          <AgentTrace events={agentEvents} />
        </div>
      {/if}
    </div>
  {/if}
</div>
