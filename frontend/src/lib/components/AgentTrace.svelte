<script lang="ts">
  import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
  import SparklesIcon from '@lucide/svelte/icons/sparkles';
  import SearchIcon from '@lucide/svelte/icons/search';
  import CircleCheckIcon from '@lucide/svelte/icons/circle-check';
  import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
  import {
    Collapsible,
    CollapsibleTrigger,
    CollapsibleContent,
  } from '$lib/components/ui/collapsible';
  import { Trace, TraceLine } from '$lib/components/ui/trace';
  import Markdown from '$lib/components/Markdown.svelte';
  import CitedSources from '$lib/components/CitedSources.svelte';

  interface CitedSource {
    id: string;
    integrationDomain: string;
    title: string | null;
    url: string | null;
    snippet: string;
    score: number;
  }

  // Mirrors agent/src/types.ts's AgentStreamEvent - duplicated, not
  // imported, same as everywhere else this wire contract is documented.
  // A tool call always arrives as an "action" (short human phrase)
  // immediately followed by a "query" (the real tool name + full args) -
  // rendering each event in arrival order is enough to pair them
  // correctly without any extra bookkeeping.
  interface AgentThoughtEvent {
    type: 'thought';
    step: number;
    thought: string;
  }
  interface AgentActionEvent {
    type: 'action';
    step: number;
    action: string;
  }
  interface AgentQueryEvent {
    type: 'query';
    step: number;
    query: Record<string, any>;
  }
  interface AgentCompletionEvent {
    type: 'completion';
    outcome: 'answered' | 'max_steps_exceeded' | 'error';
    answer: string;
    stepsUsed: number;
    sources?: CitedSource[];
    errorDetail?: string;
  }
  export type AgentTraceEvent =
    | AgentThoughtEvent
    | AgentActionEvent
    | AgentQueryEvent
    | AgentCompletionEvent;

  let {
    events,
    integrationCatalog,
    onOpenContent,
    isRunning = false,
  }: {
    events: AgentTraceEvent[];
    integrationCatalog: Record<string, { display: 'external' | 'internal' }>;
    onOpenContent: (arg: { id: string; title: string }) => void;
    isRunning?: boolean;
  } = $props();

  // Collapse the raw event stream into one row per trace step: a reasoning
  // row for each thought, and a tool row that pairs each "action" title with
  // the "query" args that immediately follow it (expandable). The completion
  // event is rendered on its own below, not as a step.
  type TraceRow = {
    kind: 'thought' | 'tool';
    title: string;
    query: Record<string, any> | null;
  };

  const rows = $derived.by(() => {
    const out: TraceRow[] = [];
    for (const event of events) {
      if (event.type === 'thought') {
        out.push({ kind: 'thought', title: event.thought, query: null });
      } else if (event.type === 'action') {
        out.push({ kind: 'tool', title: event.action, query: null });
      } else if (event.type === 'query') {
        const last = out[out.length - 1];
        if (last && last.kind === 'tool' && last.query === null) {
          last.query = event.query;
        } else {
          out.push({ kind: 'tool', title: 'Tool call', query: event.query });
        }
      }
    }
    return out;
  });

  const completion = $derived(
    events.find((e) => e.type === 'completion') as
      | AgentCompletionEvent
      | undefined,
  );
</script>

{#snippet thoughtIcon()}
  <SparklesIcon />
{/snippet}
{#snippet toolIcon()}
  <SearchIcon />
{/snippet}
{#snippet answerIcon()}
  <CircleCheckIcon />
{/snippet}
{#snippet errorIcon()}
  <TriangleAlertIcon />
{/snippet}

<Trace>
  {#each rows as row, i (i)}
    <TraceLine
      icon={row.kind === 'thought' ? thoughtIcon : toolIcon}
      status={isRunning && !completion && i === rows.length - 1
        ? 'running'
        : 'none'}
    >
      {#if row.kind === 'tool' && row.query}
        <Collapsible>
          <CollapsibleTrigger
            class="group text-foreground hover:text-foreground/80 flex w-full items-center gap-1 text-left text-sm"
          >
            <span class="truncate">{row.title}</span>
            <ChevronDownIcon
              class="text-muted-foreground size-3 shrink-0 transition-transform group-data-[state=open]:rotate-180"
            />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <pre
              class="bg-background mt-1 overflow-x-auto rounded-md p-2 text-xs"><code
                >{JSON.stringify(row.query, null, 2)}</code
              ></pre>
          </CollapsibleContent>
        </Collapsible>
      {:else}
        <span class="text-muted-foreground text-sm leading-relaxed"
          >{row.title}</span
        >
      {/if}
    </TraceLine>
  {/each}

  {#if completion && completion.outcome === 'error'}
    <TraceLine icon={errorIcon} status="error">
      <span class="text-destructive text-sm">
        {completion.errorDetail || 'The agent stopped on an error.'}
      </span>
    </TraceLine>
  {:else if completion}
    <TraceLine icon={answerIcon}>
      <span class="text-foreground text-sm font-medium">
        {completion.outcome === 'max_steps_exceeded'
          ? 'Answer (stopped at the step limit)'
          : 'Answer'}
      </span>
    </TraceLine>
  {/if}
</Trace>

{#if completion && completion.outcome !== 'error'}
  <!-- Aligned under the trace body column (bubble 1.5rem + gap 0.75rem). -->
  <div class="mt-1 pl-9">
    <div class="text-foreground text-sm leading-relaxed">
      <Markdown text={completion.answer} />
    </div>
    <CitedSources
      sources={completion.sources ?? []}
      {integrationCatalog}
      {onOpenContent}
    />
  </div>
{/if}
