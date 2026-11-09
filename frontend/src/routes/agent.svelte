<script lang="ts">
  import { Bot } from 'lucide-svelte';

  import { Input } from '$lib/components/ui/input';
  import { Button } from '$lib/components/ui/button';
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
  } from '$lib/components/ui/select';
  import { Card, CardContent } from '$lib/components/ui/card';
  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';

  // Minimal, intentionally throwaway test harness for the internal
  // agent service (search/agent) - one query, one append-only output
  // area. Not the polished UX; just confirms the whole pipeline works.
  // See Trello card uiO3yWuw for the full design history.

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
    outputParagraphs = ['Processing...'];
    isRunning = true;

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

  fetchFilterOptions();
</script>

<div class="mx-auto max-w-2xl px-4 py-8">
  <div class="mb-4 flex items-center gap-2">
    <Bot class="size-5" />
    <h1 class="text-lg font-semibold">Agent (test)</h1>
  </div>

  <div class="mb-4 flex flex-wrap gap-2">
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
  </div>

  <div class="mb-4 flex gap-2">
    <Input
      bind:value={query}
      placeholder="Ask the agent a question..."
      onkeydown={(e) => e.key === 'Enter' && handleRun()}
      disabled={isRunning}
    />
    <Button onclick={handleRun} disabled={isRunning || !selectedAgentConfigId}>
      {isRunning ? 'Running...' : 'Run'}
    </Button>
  </div>

  {#if outputParagraphs.length > 0}
    <Card>
      <CardContent class="space-y-2">
        {#each outputParagraphs as paragraph}
          <p class="text-sm">{paragraph}</p>
        {/each}
      </CardContent>
    </Card>
  {/if}
</div>
