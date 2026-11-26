<script lang="ts">
  import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
  import {
    Collapsible,
    CollapsibleTrigger,
    CollapsibleContent,
  } from '#lib/components/ui/collapsible/index.js';
  import Markdown from '#lib/components/Markdown.svelte';
  import CitedSources from '#lib/components/CitedSources.svelte';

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
  }: {
    events: AgentTraceEvent[];
    integrationCatalog: Record<string, { display: 'external' | 'internal' }>;
    onOpenContent: (arg: { id: string; title: string }) => void;
  } = $props();
</script>

<div class="space-y-2">
  {#each events as event, i (i)}
    {#if event.type === 'thought'}
      <p class="text-muted-foreground text-sm leading-relaxed">
        {event.thought}
      </p>
    {:else if event.type === 'action'}
      <p class="text-muted-foreground text-sm leading-relaxed">
        {event.action}
      </p>
    {:else if event.type === 'query'}
      <Collapsible>
        <CollapsibleTrigger
          class="text-muted-foreground hover:text-foreground flex items-center gap-1 text-xs"
        >
          <ChevronDownIcon
            class="size-3 transition-transform data-[state=open]:rotate-180"
          />
          View Full Query
        </CollapsibleTrigger>
        <CollapsibleContent>
          <pre
            class="bg-background mt-1 overflow-x-auto rounded-md p-2 text-xs"><code
              >{JSON.stringify(event.query, null, 2)}</code
            ></pre>
        </CollapsibleContent>
      </Collapsible>
    {:else if event.type === 'completion'}
      <p class="text-foreground mt-2 text-sm font-medium">Answer:</p>
      <div class="text-foreground text-sm leading-relaxed">
        <Markdown text={event.answer} />
      </div>
      <CitedSources
        sources={event.sources ?? []}
        {integrationCatalog}
        {onOpenContent}
      />
    {/if}
  {/each}
</div>
