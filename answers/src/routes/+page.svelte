<script lang="ts">
  import { onMount } from 'svelte';
  import { Search, Sparkles, Bot } from 'lucide-svelte';

  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Skeleton } from '#lib/components/ui/skeleton/index.js';
  import * as Card from '#lib/components/ui/card/index.js';
  import Markdown from '#lib/components/Markdown.svelte';
  import CitedSources from '#lib/components/CitedSources.svelte';
  import AgentTrace from '#lib/components/AgentTrace.svelte';
  import ThemeToggle from '#lib/components/ThemeToggle.svelte';

  // Every source here is a crawled web page with a real URL, so citations
  // always link out - nothing opens in-app.
  const integrationCatalog: Record<string, { display: 'external' }> = {};
  const noInAppContent = () => {};

  const EXAMPLES = [
    'How do I install Yew Search?',
    'What does the agent add-on do?',
    'Can Yew Search index my Gmail?',
  ];

  interface Result {
    id: string;
    title: string;
    url: string | null;
    snippet: string;
  }

  interface CitedSource {
    id: string;
    integrationDomain: string;
    title: string | null;
    url: string | null;
    snippet: string;
    score: number;
  }

  let input = $state('');
  let asked = $state('');
  let searchQueryId = $state<string | null>(null);

  let results = $state<Result[]>([]);
  let total = $state(0);
  let page = $state(1);
  let perPage = $state(10);
  let isSearching = $state(false);
  let searchError = $state<string | null>(null);

  let summary = $state<string | null>(null);
  let summarySources = $state<CitedSource[]>([]);
  let isSummaryLoading = $state(false);
  let summarySource: EventSource | null = null;

  let agentEvents = $state<any[]>([]);
  let isAgentRunning = $state(false);
  let agentError = $state<string | null>(null);
  let agentSource: EventSource | null = null;

  let totalPages = $derived(Math.max(1, Math.ceil(total / perPage)));

  // ?s=<searchQueryId> makes a question shareable: reloading replays the
  // stored results and summary instead of asking again.
  function writeUrl() {
    const url = new URL(window.location.href);
    url.search = '';
    if (searchQueryId) url.searchParams.set('s', searchQueryId);
    if (page > 1) url.searchParams.set('page', String(page));
    window.history.replaceState({}, '', url);
  }

  async function readError(response: Response): Promise<string> {
    try {
      const data = await response.json();
      if (data?.message) return data.message;
    } catch {
      // fall through
    }
    return response.status === 429
      ? 'Too many questions at once. Try again in a minute.'
      : 'Something went wrong. Try again.';
  }

  async function loadResults(params: URLSearchParams): Promise<boolean> {
    isSearching = true;
    searchError = null;
    try {
      const response = await fetch(`/api/search/results?${params}`);
      if (!response.ok) {
        searchError = await readError(response);
        results = [];
        total = 0;
        return false;
      }
      const data = await response.json();
      searchQueryId = data.searchQueryId;
      results = data.results;
      total = data.total;
      page = data.page;
      perPage = data.perPage;
      writeUrl();
      return true;
    } catch {
      searchError = "Couldn't reach the server. Try again.";
      return false;
    } finally {
      isSearching = false;
    }
  }

  function stopStreams() {
    summarySource?.close();
    summarySource = null;
    agentSource?.close();
    agentSource = null;
  }

  function loadSummary() {
    if (!searchQueryId) return;
    summarySource?.close();
    summary = null;
    summarySources = [];
    isSummaryLoading = true;

    summarySource = new EventSource(
      `/api/search/rag?searchQueryId=${searchQueryId}`,
    );
    summarySource.onmessage = (raw) => {
      const event = JSON.parse(raw.data);
      if (event.type === 'chunk') {
        summary = (summary ?? '') + event.text;
      } else if (event.type === 'done') {
        if (event.status?.startsWith('processed')) {
          summarySources = event.sources ?? [];
        } else {
          summary = null;
        }
        isSummaryLoading = false;
        summarySource?.close();
      } else if (event.type === 'error') {
        summary = null;
        isSummaryLoading = false;
        summarySource?.close();
      }
    };
    summarySource.onerror = () => {
      isSummaryLoading = false;
      summarySource?.close();
    };
  }

  function askAgent() {
    if (!searchQueryId || isAgentRunning) return;
    agentSource?.close();
    agentEvents = [];
    agentError = null;
    isAgentRunning = true;

    agentSource = new EventSource(
      `/api/search/agent?searchQueryId=${searchQueryId}`,
    );
    agentSource.onmessage = (raw) => {
      const event = JSON.parse(raw.data);
      agentEvents = [...agentEvents, event];
      if (event.type === 'completion') {
        isAgentRunning = false;
        agentSource?.close();
      }
    };
    agentSource.onerror = () => {
      // EventSource hides the status, so check whether this was the limit.
      if (agentEvents.length === 0) {
        agentError =
          "The agent couldn't answer right now. It may have hit today's limit - search and the summary still work.";
      }
      isAgentRunning = false;
      agentSource?.close();
    };
  }

  async function ask(question: string) {
    const q = question.trim();
    if (!q || isSearching) return;
    stopStreams();
    agentEvents = [];
    agentError = null;
    input = q;
    asked = q;
    searchQueryId = null;
    page = 1;

    if (await loadResults(new URLSearchParams({ q }))) {
      loadSummary();
    }
  }

  async function goToPage(next: number) {
    if (!searchQueryId || next < 1 || next > totalPages) return;
    await loadResults(
      new URLSearchParams({ searchQueryId, page: String(next) }),
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  onMount(() => {
    const params = new URLSearchParams(window.location.search);
    const shared = params.get('s');
    if (shared) {
      loadResults(
        new URLSearchParams({
          searchQueryId: shared,
          page: params.get('page') ?? '1',
        }),
      ).then((ok) => {
        if (ok) {
          asked = 'Shared question';
          loadSummary();
        }
      });
    }
    return stopStreams;
  });
</script>

<div class="bg-background text-foreground min-h-screen">
  <main class="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-12 sm:py-16">
    <header class="flex flex-col gap-3">
      <div class="flex items-center justify-between">
        <p class="text-primary text-xs font-semibold tracking-widest uppercase">
          Yew Search
        </p>
        <ThemeToggle />
      </div>
      <h1 class="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
        Ask anything about Yew Search
      </h1>
      <p class="text-muted-foreground max-w-prose">
        Answered from Yew Search's own documentation, by Yew Search itself. This page is a Yew Search
        install searching one source: the docs.
      </p>
    </header>

    <form
      class="flex gap-2"
      onsubmit={(event) => {
        event.preventDefault();
        ask(input);
      }}
    >
      <Input
        bind:value={input}
        placeholder="How do I connect Gmail?"
        maxlength={500}
        aria-label="Your question"
        class="h-11"
      />
      <Button type="submit" class="h-11 gap-2" disabled={isSearching}>
        <Search class="h-4 w-4" />
        Ask
      </Button>
    </form>

    {#if !searchQueryId && !isSearching && !searchError}
      <div class="flex flex-wrap gap-2">
        {#each EXAMPLES as example (example)}
          <button
            type="button"
            class="border-border hover:bg-accent focus-visible:ring-ring rounded-full border px-3 py-1.5 text-sm focus-visible:ring-2 focus-visible:outline-none"
            onclick={() => ask(example)}
          >
            {example}
          </button>
        {/each}
      </div>
    {/if}

    {#if searchError}
      <p class="text-destructive text-sm" role="alert">{searchError}</p>
    {/if}

    {#if searchQueryId || isSearching}
      <!-- Summary -->
      <Card.Root>
        <Card.Header>
          <Card.Title class="flex items-center gap-2 text-base">
            <Sparkles class="text-primary h-4 w-4" />
            Answer
          </Card.Title>
          {#if asked}
            <Card.Description>{asked}</Card.Description>
          {/if}
        </Card.Header>
        <Card.Content>
          {#if summary}
            <Markdown text={summary} />
            <CitedSources
              sources={summarySources}
              {integrationCatalog}
              onOpenContent={noInAppContent}
            />
          {:else if isSummaryLoading || isSearching}
            <div class="flex flex-col gap-2">
              <Skeleton class="h-4 w-full" />
              <Skeleton class="h-4 w-11/12" />
              <Skeleton class="h-4 w-2/3" />
            </div>
          {:else}
            <p class="text-muted-foreground text-sm">
              No summary for this one. The results below may still help.
            </p>
          {/if}

          <div class="border-border/60 mt-5 border-t pt-4">
            {#if agentEvents.length > 0}
              <AgentTrace
                events={agentEvents}
                {integrationCatalog}
                onOpenContent={noInAppContent}
              />
            {:else if agentError}
              <p class="text-muted-foreground text-sm">{agentError}</p>
            {:else}
              <div class="flex flex-wrap items-center gap-3">
                <Button
                  variant="outline"
                  class="gap-2"
                  disabled={!searchQueryId || isAgentRunning}
                  onclick={askAgent}
                >
                  <Bot class="h-4 w-4" />
                  {isAgentRunning ? 'The agent is working...' : 'Ask the agent'}
                </Button>
                <p class="text-muted-foreground text-xs">
                  The agent runs its own searches and writes a fuller answer. It
                  takes longer.
                </p>
              </div>
            {/if}
          </div>
        </Card.Content>
      </Card.Root>

      <!-- Results -->
      <section class="flex flex-col gap-4" aria-label="Matching pages">
        {#if isSearching}
          {#each Array(3) as _, i (i)}
            <div class="flex flex-col gap-2">
              <Skeleton class="h-5 w-1/2" />
              <Skeleton class="h-4 w-full" />
            </div>
          {/each}
        {:else if results.length === 0}
          <p class="text-muted-foreground text-sm">
            No pages in the docs match that.
          </p>
        {:else}
          <p class="text-muted-foreground text-sm tabular-nums">
            {total}
            {total === 1 ? 'page' : 'pages'} in the docs
          </p>
          {#each results as result (result.id)}
            <article class="flex flex-col gap-1">
              {#if result.url}
                <a
                  href={result.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-primary font-medium hover:underline"
                >
                  {result.title}
                </a>
                <span class="text-muted-foreground truncate text-xs">
                  {result.url}
                </span>
              {:else}
                <span class="font-medium">{result.title}</span>
              {/if}
              <p class="text-muted-foreground line-clamp-2 text-sm">
                {result.snippet}
              </p>
            </article>
          {/each}

          {#if totalPages > 1}
            <nav class="flex items-center gap-3" aria-label="Result pages">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onclick={() => goToPage(page - 1)}>Previous</Button
              >
              <span class="text-muted-foreground text-sm tabular-nums">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onclick={() => goToPage(page + 1)}>Next</Button
              >
            </nav>
          {/if}
        {/if}
      </section>
    {/if}

    <footer
      class="border-border text-muted-foreground mt-8 border-t pt-6 text-sm"
    >
      Yew Search is a self-hosted search engine for your own email, files and
      sites.
      <a
        href="https://docs.yewsearch.com/homelab/getting-started/"
        class="text-primary hover:underline">Run your own</a
      >
      or
      <a href="https://yewsearch.com" class="text-primary hover:underline"
        >learn more</a
      >.
    </footer>
  </main>
</div>
