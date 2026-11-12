<script lang="ts">
  import { Send } from 'lucide-svelte';

  import { Input } from '$lib/components/ui/input';
  import { Button } from '$lib/components/ui/button';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
  } from '$lib/components/ui/select';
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

  // Mirrors agent/src/types.ts's AgentStreamEvent - duplicated, not
  // imported, same as everywhere else this wire contract is documented.
  interface AgentStatusEvent {
    type: 'status';
    requestId: string;
    timestamp: string;
    step: number;
    message: string;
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

  type AgentStreamEvent = AgentStatusEvent | AgentCompletionEvent;

  let query = $state('');
  let agentConfigs = $state<AgentConfigOption[]>([]);
  let selectedAgentConfigId = $state('');
  let embeddingConfigs = $state<EmbeddingConfigOption[]>([]);
  let selectedEmbeddingConfigId = $state('');
  let outputParagraphs = $state<string[]>([]);
  let isRunning = $state(false);
  let hasRun = $state(false);
  let eventSource: EventSource | null = null;

  function configLabel(c: AgentConfigOption | EmbeddingConfigOption): string {
    return c.name || c.config?.model || 'Unnamed config';
  }

  async function fetchFilterOptions() {
    const [agentConfigsRes, embeddingConfigsRes] = await Promise.all([
      authenticatedFetch(`${config.BACKEND_URL}/v1/agent-config?limit=100`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
      }),
      authenticatedFetch(
        `${config.BACKEND_URL}/v1/embedding-config?limit=100`,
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
  }

  function handleRun() {
    if (!query.trim() || !selectedAgentConfigId || isRunning) return;

    eventSource?.close();
    outputParagraphs = [];
    isRunning = true;
    hasRun = true;

    const params = new URLSearchParams({
      q: query,
      agentConfigId: selectedAgentConfigId,
    });
    if (selectedEmbeddingConfigId) {
      params.set('embeddingConfigId', selectedEmbeddingConfigId);
    }

    eventSource = new EventSource(
      `${config.BACKEND_URL}/v1/search/agent?${params.toString()}`,
      { withCredentials: true },
    );

    eventSource.onmessage = (raw) => {
      const event: AgentStreamEvent = JSON.parse(raw.data);

      if (event.type === 'status') {
        outputParagraphs = [...outputParagraphs, event.message];
      } else {
        outputParagraphs = [...outputParagraphs, event.answer];
        // Always close on completion - an EventSource left open
        // auto-reconnects on any later disconnect, which would silently
        // resubmit this exact query. See Trello card bLI54IgH for the
        // broader (deferred) version of this concern.
        eventSource?.close();
        isRunning = false;
      }
    };

    eventSource.onerror = () => {
      outputParagraphs = [...outputParagraphs, 'Connection error.'];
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
  {/if}

  {#if embeddingConfigs.length > 0}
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

      {#if isRunning && outputParagraphs.length === 0}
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
      {:else if outputParagraphs.length > 0}
        <div class="bg-muted mb-6 rounded-lg p-4" aria-live="polite">
          <div class="space-y-2">
            {#each outputParagraphs as paragraph, i}
              <p
                class="text-sm leading-relaxed {i ===
                  outputParagraphs.length - 1 && !isRunning
                  ? 'text-foreground'
                  : 'text-muted-foreground'}"
              >
                {paragraph}
              </p>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  {/if}
</div>
