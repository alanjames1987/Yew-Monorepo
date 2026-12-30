<script lang="ts">
  import type { ContentFields } from '$lib/content';
  import { canAny, loadPermissions } from '$lib/stores/permissions';
  // @ts-nocheck - bits-ui pagination slot props type inference issue
  import { Search, ChevronDown } from 'lucide-svelte';
  import { onMount } from 'svelte';
  import {
    followRouteQuery,
    getLiveRouteParam,
    updateRouteQuery,
  } from '$lib/url';
  import { toast } from 'svelte-sonner';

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
  import {
    Tabs,
    TabsList,
    TabsTrigger,
    TabsContent,
  } from '$lib/components/ui/tabs';
  import {
    Sheet,
    SheetClose,
    SheetContent,
    SheetFooter,
    SheetHeader,
    SheetTitle,
  } from '$lib/components/ui/sheet';
  import {
    PaginationContent,
    PaginationEllipsis,
  } from '$lib/components/ui/pagination';
  import { Toaster } from '$lib/components/ui/sonner';
  import AgentTrace from '$lib/components/AgentTrace.svelte';
  import CitedSources from '$lib/components/CitedSources.svelte';
  import Markdown from '$lib/components/Markdown.svelte';
  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';
  import { UserOrganizations } from '$lib/organizations.svelte';
  import { withActiveOrganization } from '$lib/active-organization';

  // Types
  interface SearchResult {
    id: string;
    title: string;
    url: string;
    body: string;
    icon: string;
    source: string;
    // "external" (default) - url is a real browsable link. "internal" -
    // url is not a usable link (e.g. FTP's raw remote file path); the
    // title opens the content sidebar instead of navigating. Driven by
    // the integration manifest's own `display` field, not an
    // if-statement on domain/name here. See Trello card RJSHPL3p.
    display: 'external' | 'internal';
  }

  interface ApiSearchResult {
    id: string;
    userId: string;
    userIntegrationId: string;
    integrationDomain: string;
    content: ContentFields;
    contentSize: number | null;
    externalId: string | null;
    externalTimestamp: string | null;
    searchableText: string | null;
    createdAt: string;
    updatedAt: string;
  }

  interface ApiSearchResponse {
    requestId: string;
    timestamp: string;
    operation: string;
    query: {
      q: string;
      skip: number;
      limit: number;
    };
    pagination: {
      total: number;
    };
    results: ApiSearchResult[];
    // Id of the search_query row recorded for this search - threaded into the
    // rag/agent calls so their stored output links back to this search.
    searchQueryId: string;
  }

  interface EmbeddingConfigOption {
    id: string;
    name: string | null;
    model: string | null;
    organizationId?: string;
  }

  interface RagConfigOption {
    id: string;
    name: string | null;
    model: string | null;
    organizationId?: string;
  }

  interface AgentConfigOption {
    id: string;
    name: string | null;
    model: string | null;
    organizationId?: string;
  }

  interface RerankConfigOption {
    id: string;
    name: string | null;
    model: string | null;
    organizationId?: string;
  }

  interface CitationConfigOption {
    id: string;
    name: string | null;
    model: string | null;
    organizationId?: string;
  }

  // A cited source from the summary's `done` SSE event (sources: CitedSource[]).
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
    query: Record<string, unknown>;
  }

  interface AgentCompletionEvent {
    type: 'completion';
    requestId: string;
    timestamp: string;
    outcome: 'answered' | 'max_steps_exceeded' | 'error';
    answer: string;
    stepsUsed: number;
    sources?: CitedSource[];
    errorDetail?: string;
  }

  type AgentStreamEvent =
    | AgentThoughtEvent
    | AgentActionEvent
    | AgentQueryEvent
    | AgentCompletionEvent;

  interface UserIntegrationOption {
    id: string;
    integrationDomain: string;
    name: string | null;
  }

  interface IntegrationManifest {
    domain: string;
    name: string;
    display?: 'external' | 'internal';
  }

  // Constants
  const RESULTS_PER_PAGE = 10;

  // State
  let searchQuery = $state('');
  let searchInput = $state('');
  let searchResults = $state<SearchResult[]>([]);
  let isLoading = $state(false);
  let hasSearched = $state(false);

  // Summary - a separate request to /v1/search/rag, fired alongside
  // the main search rather than blocking on it, with its own independent
  // loading state (same skeleton-then-fill pattern as searchResults).
  let summaryText = $state<string | null>(null);
  let summarySources = $state<CitedSource[]>([]);
  let isSummaryLoading = $state(false);
  let summaryEventSource: EventSource | null = null;

  // Agent - unlike the summary above, this never runs on its own. It's
  // triggered only by an explicit user action (see runAgent), and its
  // state is independent of which answer tab is currently visible - a
  // run keeps streaming into agentEvents in the background even while
  // the Summary tab is showing. There is deliberately no reset/retry
  // affordance yet - once a run exists for the current query, this is
  // its terminal state.
  let activeAnswerTab = $state<'summary' | 'agent'>('summary');
  let agentConfigs = $state<AgentConfigOption[]>([]);
  let selectedAgentConfigId = $state<string>('');
  let agentEvents = $state<AgentStreamEvent[]>([]);
  let isAgentRunning = $state(false);
  let hasAgentRun = $state(false);
  let agentEventSource: EventSource | null = null;

  // Content sidebar - for "internal"-display results (see SearchResult's
  // display field), opened in place of navigating to a non-URL source.
  // Always hits the REST userIntegrationContent.readOne endpoint, never
  // the MCP server - MCP is for the agent only, not UI rendering. This
  // first pass renders only content.body, with content.source (e.g.
  // FTP's remote file path) shown as the sidebar's title. See Trello
  // card RJSHPL3p.
  let contentSidebarOpen = $state(false);
  let contentSidebarLoading = $state(false);
  let contentSidebarTitle = $state('');
  let contentSidebarBody = $state('');
  let contentSidebarError = $state('');
  // The open record's id, mirrored into the URL as userIntegrationContentId
  // so a hard refresh reopens the sidebar (z8HBGUFF).
  let contentSidebarContentId = $state<string | null>(null);

  // Id of the search_query recorded for the current search, threaded into the
  // rag/agent generation calls so their stored output links to this search.
  let currentSearchQueryId = $state<string | null>(null);
  // Resolves once onMount's fetchFilterOptions has applied the user's saved
  // defaults. A search started before that (typing fast on page load) would
  // be saved without them - and a saved search's configs never change, so
  // e.g. it could never get a summary. startNewSearch waits on it.
  let filterOptionsReady: Promise<void> = Promise.resolve();
  // The agent config the current search was created with. Asking with a
  // different one is a config change, so it creates a new search (qpjOXRxe).
  let currentSearchAgentConfigId = $state<string | null>(null);

  // Pagination state
  let currentPage = $state(1);
  let totalPages = $state(1);
  let totalResults = $state(0);

  // The person's organizations, only to label configs: a failed load just
  // leaves the names off
  const organizations = new UserOrganizations();

  // Filters
  let embeddingConfigs = $state<EmbeddingConfigOption[]>([]);
  let selectedEmbeddingConfigId = $state<string>('');
  let ragConfigs = $state<RagConfigOption[]>([]);
  let selectedRagConfigId = $state<string>('');
  // Reranker pre-selects the user's saved default rerank config (ticket
  // JHSegjhM) when set, otherwise starts on "No Rerank" (empty).
  let rerankConfigs = $state<RerankConfigOption[]>([]);
  let selectedRerankConfigId = $state<string>('');
  // Citation pre-selects the user's saved default citation config when set,
  // otherwise starts on "No Citations" (summary-only).
  let citationConfigs = $state<CitationConfigOption[]>([]);
  let selectedCitationConfigId = $state<string>('');
  let userIntegrations = $state<UserIntegrationOption[]>([]);
  let selectedIntegrationIds = $state<string[]>([]);
  // domain -> display name/icon/link-behavior, built once from the
  // integration catalog - replaces a hardcoded per-domain map so every
  // integration (current and future) renders correctly, not just a
  // handful hardcoded up front. `display` is this same principle
  // applied to whether a result's source is a real link or should open
  // the content sidebar instead - see Trello card RJSHPL3p.
  let integrationCatalog = $state<
    Record<
      string,
      { icon: string; name: string; display: 'external' | 'internal' }
    >
  >({});
  let filtersLoaded = $state(false);

  // Which kinds of config this person can list, and so pick (Trello
  // 8rgMr2wW). For the rest the server uses their team's configs; the
  // search it creates says which, so the summary and agent still work.
  let canPick = $state({
    embedding: true,
    rag: true,
    agent: true,
    rerank: true,
    citation: true,
  });

  // The config/integration dropdowns are "Advanced Options", hidden behind a
  // toggle so the default search UI is just a search box. Trello 5Jln7nLD.
  let showAdvancedOptions = $state(false);
  // Answer tabs: when this person can pick configs, or their team's
  // configs include one
  let showSummary = $derived(ragConfigs.length > 0 || !!selectedRagConfigId);
  let showAgent = $derived(agentConfigs.length > 0 || !!selectedAgentConfigId);
  let hasAdvancedOptions = $derived(
    embeddingConfigs.length > 0 ||
      ragConfigs.length > 0 ||
      rerankConfigs.length > 0 ||
      citationConfigs.length > 0 ||
      userIntegrations.length > 0,
  );

  // Helper functions

  // With configs from more than one organization, the organization tells
  // same-named ones apart
  function configLabel(c: {
    name: string | null;
    model: string | null;
    organizationId?: string;
  }): string {
    return organizations.label(
      c.name || c.model || 'Unnamed config',
      c.organizationId,
    );
  }

  function embeddingConfigLabel(c: EmbeddingConfigOption): string {
    return configLabel(c);
  }

  function ragConfigLabel(c: RagConfigOption): string {
    return configLabel(c);
  }

  // selectedEmbeddingConfigId/selectedRagConfigId of '' means "none" - the
  // explicit opt-out options below (Trello 0paoXnYb/Vsx8CxS3), not just an
  // unset default - so these trigger labels need to say so rather than
  // falling back to the generic placeholder text.
  function embeddingConfigTriggerLabel(): string {
    if (!selectedEmbeddingConfigId) return 'Do not use Vector Search';
    const found = embeddingConfigs.find(
      (c) => c.id === selectedEmbeddingConfigId,
    );
    return found ? embeddingConfigLabel(found) : 'Embedding config';
  }

  function ragConfigTriggerLabel(): string {
    if (!selectedRagConfigId) return 'No Summary';
    const found = ragConfigs.find((c) => c.id === selectedRagConfigId);
    return found ? ragConfigLabel(found) : 'Summary model';
  }

  function rerankConfigLabel(c: RerankConfigOption): string {
    return configLabel(c);
  }

  function rerankConfigTriggerLabel(): string {
    if (!selectedRerankConfigId) return 'No Rerank';
    const found = rerankConfigs.find((c) => c.id === selectedRerankConfigId);
    return found ? rerankConfigLabel(found) : 'Reranker';
  }

  function citationConfigLabel(c: CitationConfigOption): string {
    return configLabel(c);
  }

  function citationConfigTriggerLabel(): string {
    if (!selectedCitationConfigId) return 'No Citations';
    const found = citationConfigs.find(
      (c) => c.id === selectedCitationConfigId,
    );
    return found ? citationConfigLabel(found) : 'Citations';
  }

  function agentConfigLabel(c: AgentConfigOption): string {
    return configLabel(c);
  }

  function integrationLabel(ui: UserIntegrationOption): string {
    return (
      ui.name ||
      integrationCatalog[ui.integrationDomain]?.name ||
      ui.integrationDomain
    );
  }

  /**
   * Map API search result to display format
   *
   * Every integration now produces a consistent content shape
   * (title/summary/body/source/metadata - see
   * plans/user-integration-content-polymorphic.md), so no per-domain
   * branching is needed here anymore.
   */
  function mapApiResultToDisplay(apiResult: ApiSearchResult): SearchResult {
    const integration = integrationCatalog[apiResult.integrationDomain] || {
      icon: `${config.BACKEND_URL}/v1/integration/${apiResult.integrationDomain}/icon.png`,
      name: apiResult.integrationDomain,
      display: 'external' as const,
    };
    const content = apiResult.content || {};

    const title = content.title || 'Untitled';
    const body =
      content.summary ||
      content.body ||
      apiResult.searchableText ||
      'No content available';
    const url = content.source || '#';

    const userIntegration = userIntegrations.find(
      (ui) => ui.id === apiResult.userIntegrationId,
    );

    return {
      id: apiResult.id,
      title: title.substring(0, 200), // Limit title length
      body: body.substring(0, 300), // Limit body length
      url,
      icon: integration.icon,
      source: userIntegration?.name || integration.name,
      display: integration.display,
    };
  }

  // filter data loading

  async function fetchFilterOptions(
    options: {
      skipRagDefault?: boolean;
      skipEmbeddingDefault?: boolean;
      skipRerankDefault?: boolean;
      skipCitationDefault?: boolean;
    } = {},
  ) {
    try {
      const [
        embeddingConfigsRes,
        ragConfigsRes,
        agentConfigsRes,
        rerankConfigsRes,
        citationConfigsRes,
        userIntegrationsRes,
        userSettingRes,
      ] = await Promise.all([
        authenticatedFetch(
          `${config.BACKEND_URL}/v1/embedding-config?limit=100`,
          { method: 'GET', headers: { 'Content-Type': 'application/json' } },
        ),
        authenticatedFetch(`${config.BACKEND_URL}/v1/rag-config?limit=100`, {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        }),
        authenticatedFetch(`${config.BACKEND_URL}/v1/agent-config?limit=100`, {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        }),
        authenticatedFetch(`${config.BACKEND_URL}/v1/rerank-config?limit=100`, {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        }),
        authenticatedFetch(
          `${config.BACKEND_URL}/v1/citation-config?limit=100`,
          { method: 'GET', headers: { 'Content-Type': 'application/json' } },
        ),
        authenticatedFetch(
          `${config.BACKEND_URL}/v1/user-integration?limit=100`,
          { method: 'GET', headers: { 'Content-Type': 'application/json' } },
        ),
        authenticatedFetch(`${config.BACKEND_URL}/v1/user-setting`, {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        }),
      ]);

      // The user's saved defaults (ticket JHSegjhM). These pre-select the
      // dropdowns below when nothing is already selected (from the URL) and
      // the restore-skip flags don't apply. No caching yet - fetched fresh
      // alongside the config lists on each mount.
      let userSetting: {
        defaultSearchEmbeddingConfigId: string | null;
        defaultRagConfigId: string | null;
        defaultAgentConfigId: string | null;
        defaultRerankConfigId: string | null;
        defaultCitationConfigId: string | null;
      } | null = null;
      if (userSettingRes.ok) {
        userSetting = (await userSettingRes.json()).result;
      }

      // Picking a config takes reading configs (Trello DEKKnFvr). Without
      // it, they search with the configs in their settings
      const permissions = await loadPermissions();
      const pickable = (response: Response, kind: string) =>
        response.status !== 403 && canAny(permissions, [`${kind}Config.read`]);
      canPick = {
        embedding: pickable(embeddingConfigsRes, 'embedding'),
        rag: pickable(ragConfigsRes, 'rag'),
        agent: pickable(agentConfigsRes, 'agent'),
        rerank: pickable(rerankConfigsRes, 'rerank'),
        citation: pickable(citationConfigsRes, 'citation'),
      };

      if (embeddingConfigsRes.ok) {
        const data = await embeddingConfigsRes.json();
        embeddingConfigs = data.results;
        if (
          !selectedEmbeddingConfigId &&
          !options.skipEmbeddingDefault &&
          userSetting?.defaultSearchEmbeddingConfigId
        ) {
          selectedEmbeddingConfigId =
            userSetting.defaultSearchEmbeddingConfigId;
        }
      }

      if (ragConfigsRes.ok) {
        const data = await ragConfigsRes.json();
        ragConfigs = data.results;
        if (
          !selectedRagConfigId &&
          !options.skipRagDefault &&
          userSetting?.defaultRagConfigId
        ) {
          selectedRagConfigId = userSetting.defaultRagConfigId;
        }
      }

      if (agentConfigsRes.ok) {
        const data = await agentConfigsRes.json();
        agentConfigs = data.results;
        if (!selectedAgentConfigId && userSetting?.defaultAgentConfigId) {
          selectedAgentConfigId = userSetting.defaultAgentConfigId;
        }
      }

      if (rerankConfigsRes.ok) {
        const data = await rerankConfigsRes.json();
        rerankConfigs = data.results;
        if (
          !selectedRerankConfigId &&
          !options.skipRerankDefault &&
          userSetting?.defaultRerankConfigId
        ) {
          selectedRerankConfigId = userSetting.defaultRerankConfigId;
        }
      }

      if (citationConfigsRes.ok) {
        const data = await citationConfigsRes.json();
        citationConfigs = data.results;
        if (
          !selectedCitationConfigId &&
          !options.skipCitationDefault &&
          userSetting?.defaultCitationConfigId
        ) {
          selectedCitationConfigId = userSetting.defaultCitationConfigId;
        }
      }

      if (userIntegrationsRes.ok) {
        const data = await userIntegrationsRes.json();
        userIntegrations = data.results;
      }

      // Integration catalog (name/icon per domain) - fetched independent
      // of which integrations the user has connected, so it always has an
      // entry for anything a search result could reference.
      const catalogRes = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/integration?limit=100`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );
      if (catalogRes.ok) {
        const data = await catalogRes.json();
        const manifests: IntegrationManifest[] = data.results;
        const catalog: Record<
          string,
          { icon: string; name: string; display: 'external' | 'internal' }
        > = {};
        manifests.forEach((m) => {
          catalog[m.domain] = {
            name: m.name,
            icon: `${config.BACKEND_URL}/v1/integration/${m.domain}/icon.png`,
            display: m.display ?? 'external',
          };
        });
        integrationCatalog = catalog;
      }
    } catch (error) {
      console.error('Failed to fetch search filter options:', error);
    } finally {
      filtersLoaded = true;
    }
  }

  // handlers

  /**
   * handleSearchKeydown - Detects Enter key press in search input
   */
  function handleSearchKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      handleSearchClick();
    }
  }

  /**
   * handleSearchClick - Handles search button click and Enter key
   * Resets to page 1 and triggers new search
   */
  function handleSearchClick() {
    if (!searchInput.trim()) {
      return;
    }

    // Set search query and reset to first page
    searchQuery = searchInput;
    currentPage = 1;
    hasSearched = true;

    // A new search starts on the Summary tab, even if the user was last
    // looking at the Agent tab (axedASbW).
    activeAnswerTab = 'summary';

    startNewSearch();
  }

  /**
   * resetToNewSearch - Return to the empty, centered "new search" state:
   * clear the query, results, pagination, and any in-flight summary/agent
   * streams, but keep the user's filter selections. Mirrors a fresh load of
   * /search with no query parameters. Called by the $effect below when the
   * user navigates back to a param-less /search.
   */
  function resetToNewSearch() {
    summaryEventSource?.close();
    summaryEventSource = null;
    agentEventSource?.close();
    agentEventSource = null;

    searchInput = '';
    searchQuery = '';
    hasSearched = false;
    isLoading = false;

    searchResults = [];
    totalResults = 0;
    totalPages = 1;
    currentPage = 1;
    currentSearchQueryId = null;
    currentSearchAgentConfigId = null;

    summaryText = null;
    summarySources = [];
    isSummaryLoading = false;

    agentEvents = [];
    isAgentRunning = false;
    hasAgentRun = false;
    activeAnswerTab = 'summary';

    contentSidebarOpen = false;
  }

  /**
   * handlePaginationClick - Handles pagination button clicks
   */
  // Paging is a view of the same search, not a new one (qpjOXRxe): it keeps
  // the search id and only fetches that page of results.
  function handlePaginationClick(newPage: number) {
    currentPage = newPage;
    writeSearchUrl();
    fetchResults();
  }

  /**
   * handleEmbeddingConfigChange - Switches which embedding config's vector
   * index answers the query. Re-runs the current search immediately if one
   * is already active.
   */
  function handleEmbeddingConfigChange(id: string) {
    selectedEmbeddingConfigId = id;

    if (hasSearched) {
      startNewSearch();
    }
  }

  /**
   * handleRagConfigChange - Switches which rag config's model writes the
   * results summary. Re-runs the current search immediately if one is
   * already active.
   */
  function handleRagConfigChange(id: string) {
    selectedRagConfigId = id;

    if (hasSearched) {
      startNewSearch();
    }
  }

  /**
   * handleRerankConfigChange - Switches which rerank config reorders the
   * results (or "No Rerank"). Re-runs the current search immediately if one
   * is already active.
   */
  function handleRerankConfigChange(id: string) {
    selectedRerankConfigId = id;

    if (hasSearched) {
      startNewSearch();
    }
  }

  /**
   * handleCitationConfigChange - Switches which citation config scores the
   * summary's sources (or "No Citations"). Like every config change this is
   * a new search (qpjOXRxe), so results re-run too.
   */
  function handleCitationConfigChange(id: string) {
    selectedCitationConfigId = id;

    if (hasSearched) {
      startNewSearch();
    }
  }

  /**
   * handleIntegrationFilterChange - Updates which integrations to search
   * within. Empty selection means "all integrations".
   */
  function handleIntegrationFilterChange(ids: string[]) {
    selectedIntegrationIds = ids;

    if (hasSearched) {
      startNewSearch();
    }
  }

  // core logic

  /**
   * fetchSummary - The current search's summary from /v1/search/rag, by
   * searchQueryId only (qpjOXRxe). Fired alongside fetchResults rather than
   * blocking on it, with its own loading state. Streams via SSE
   * (type: 'chunk'/'done'/'error') - summaryText fills in live as the model
   * generates it; a stored summary arrives as one chunk. A skipped/failed
   * summary (still a 'done' event, see its status) just means no card
   * renders, not an error toast, since this is supplementary to the actual
   * results. See Trello card UI3QRycB.
   */
  function fetchSummary() {
    summaryEventSource?.close();

    // A search without a rag config can never have a summary (qpjOXRxe).
    if (!selectedRagConfigId || !currentSearchQueryId) {
      summaryText = null;
      isSummaryLoading = false;
      return;
    }

    isSummaryLoading = true;
    summaryText = null;
    summarySources = [];

    // Everything (q, filters, configs) comes from the saved search; a summary
    // already generated for it is replayed, not regenerated.
    const apiUrl = new URL(`${config.BACKEND_URL}/v1/search/rag`);
    apiUrl.searchParams.set('searchQueryId', currentSearchQueryId);

    summaryEventSource = new EventSource(
      withActiveOrganization(apiUrl.toString()),
      {
        withCredentials: true,
      },
    );

    summaryEventSource.onmessage = (raw) => {
      const event = JSON.parse(raw.data);

      if (event.type === 'chunk') {
        summaryText = (summaryText ?? '') + event.text;
      } else if (event.type === 'done') {
        if (!event.status.startsWith('processed')) {
          summaryText = null;
          summarySources = [];
        } else {
          summarySources = event.sources ?? [];
        }
        isSummaryLoading = false;
        summaryEventSource?.close();
      } else if (event.type === 'error') {
        summaryText = null;
        isSummaryLoading = false;
        summaryEventSource?.close();
      }
    };

    summaryEventSource.onerror = () => {
      summaryText = null;
      summarySources = [];
      isSummaryLoading = false;
      summaryEventSource?.close();
    };
  }

  /**
   * runAgent - Opt-in only, never fired automatically. Unlike
   * fetchSummary, this runs the agent's own independent MCP retrieval
   * loop rather than summarizing the current result set, so it's
   * deliberately gated behind an explicit button rather than firing
   * alongside every search. Once started, the run is independent of
   * which answer tab is visible - switching to the Summary tab mid-run
   * does not cancel it; agentEvents keeps accumulating in the
   * background and is simply re-shown whenever the Agent tab is active
   * again. No reset/retry yet - this is the terminal state for the
   * current query once it completes.
   */
  async function runAgent() {
    if (!selectedAgentConfigId || isAgentRunning || !currentSearchQueryId) {
      return;
    }

    // A different agent model than the search was created with is a config
    // change: make a new search with it first (qpjOXRxe).
    if (selectedAgentConfigId !== currentSearchAgentConfigId) {
      const created = await startNewSearch();
      if (!created) return;
    }

    agentEventSource?.close();
    agentEvents = [];
    isAgentRunning = true;
    hasAgentRun = true;

    // Everything comes from the saved search; an answer already generated
    // for it is replayed, not run again.
    const apiUrl = new URL(`${config.BACKEND_URL}/v1/search/agent`);
    apiUrl.searchParams.set('searchQueryId', currentSearchQueryId!);

    agentEventSource = new EventSource(
      withActiveOrganization(apiUrl.toString()),
      {
        withCredentials: true,
      },
    );

    agentEventSource.onmessage = (raw) => {
      const event: AgentStreamEvent = JSON.parse(raw.data);

      agentEvents = [...agentEvents, event];

      if (event.type === 'completion') {
        agentEventSource?.close();
        isAgentRunning = false;
      }
    };

    agentEventSource.onerror = () => {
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
      agentEventSource?.close();
      isAgentRunning = false;
    };
  }

  /**
   * openContentSidebar - For a "display: internal" result, fetches the
   * full record via REST (GET /v1/user-integration-content/:id) and
   * shows content.body in the sidebar, with content.source (e.g. the
   * remote file path) as its title. Never calls the MCP server - that's
   * for the agent only.
   */
  async function openContentSidebar(
    result: { id: string; title: string },
    { restoring = false }: { restoring?: boolean } = {},
  ) {
    contentSidebarOpen = true;
    contentSidebarContentId = result.id;
    // On restore the id is already in the URL (writeSearchUrl keeps it while
    // the sidebar is open), so don't push a duplicate history entry.
    if (!restoring) {
      updateRouteQuery({ userIntegrationContentId: result.id });
    }
    contentSidebarLoading = true;
    contentSidebarTitle = '';
    contentSidebarBody = '';
    contentSidebarError = '';

    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-integration-content/${result.id}`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );

      if (!response.ok) {
        throw new Error(`Failed to load content: ${response.statusText}`);
      }

      const data = await response.json();
      const content = data.result?.content || {};
      contentSidebarTitle = content.source || result.title;
      contentSidebarBody = content.body || 'No content available.';
    } catch (error) {
      console.error('Failed to load content for sidebar:', error);
      contentSidebarError =
        error instanceof Error ? error.message : 'Failed to load content';
    } finally {
      contentSidebarLoading = false;
    }
  }

  /**
   * writeSearchUrl - The search page's URL is just the saved search's id
   * (qpjOXRxe): #/search?searchQueryId=...&page=N. A hard refresh restores
   * everything else from the search record. Lives in the hash's own
   * querystring, not the page's (see Trello pWV3oebq). An open content
   * sidebar stays in it too (z8HBGUFF).
   */
  function writeSearchUrl() {
    const params = new URLSearchParams();
    if (currentSearchQueryId) {
      params.set('searchQueryId', currentSearchQueryId);
    }
    if (currentPage > 1) {
      params.set('page', currentPage.toString());
    }
    if (contentSidebarOpen && contentSidebarContentId) {
      params.set('userIntegrationContentId', contentSidebarContentId);
    }

    const url = new URL(window.location.href);
    url.search = '';
    url.hash = `/search?${params.toString()}`;
    window.history.pushState({}, '', url);
  }

  // Answers belong to one search: a new search discards any agent run.
  function resetAgentState() {
    agentEventSource?.close();
    agentEvents = [];
    isAgentRunning = false;
    hasAgentRun = false;
  }

  /**
   * startNewSearch - Saves a new search (POST /v1/search-query) with the
   * query and every current selection, then fetches its first page of
   * results and its summary in parallel - both by the new id, so the
   * summary is always linked to the right search (qpjOXRxe). Called for a
   * new query and for every config/filter change; never for paging.
   * Returns false if the search couldn't be created.
   */
  async function startNewSearch(): Promise<boolean> {
    isLoading = true;
    await filterOptionsReady;
    resetAgentState();
    summaryEventSource?.close();
    summaryText = null;
    summarySources = [];

    // Kinds this person can't pick are left to the server (team configs)
    const body: Record<string, unknown> = { q: searchQuery };
    if (canPick.embedding && selectedEmbeddingConfigId)
      body.embeddingConfigId = selectedEmbeddingConfigId;
    if (canPick.rerank && selectedRerankConfigId)
      body.rerankConfigId = selectedRerankConfigId;
    if (canPick.rag && selectedRagConfigId)
      body.ragConfigId = selectedRagConfigId;
    if (canPick.agent && selectedAgentConfigId)
      body.agentConfigId = selectedAgentConfigId;
    if (canPick.citation && selectedCitationConfigId)
      body.citationConfigId = selectedCitationConfigId;
    if (selectedIntegrationIds.length > 0) {
      body.inUserIntegrationIds = selectedIntegrationIds;
    }

    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/search-query`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
      );
      if (!response.ok) {
        throw new Error(`Search failed: ${response.statusText}`);
      }
      const data = await response.json();
      currentSearchQueryId = data.result.id;
      // The configs the server chose for kinds this person can't pick
      const used = data.result.query ?? {};
      if (!canPick.embedding)
        selectedEmbeddingConfigId = used.embeddingConfigId ?? '';
      if (!canPick.rerank) selectedRerankConfigId = used.rerankConfigId ?? '';
      if (!canPick.rag) selectedRagConfigId = used.ragConfigId ?? '';
      if (!canPick.agent) selectedAgentConfigId = used.agentConfigId ?? '';
      if (!canPick.citation)
        selectedCitationConfigId = used.citationConfigId ?? '';
      currentSearchAgentConfigId = used.agentConfigId ?? null;
    } catch (error) {
      console.error('Search error:', error);
      toast.error(
        error instanceof Error ? error.message : 'Failed to perform search',
      );
      searchResults = [];
      totalResults = 0;
      totalPages = 1;
      isLoading = false;
      return false;
    }

    currentPage = 1;
    writeSearchUrl();
    fetchSummary();
    await fetchResults();
    return true;
  }

  /**
   * fetchResults - One page of the current search's results
   * (GET /v1/search/results). The search itself never changes here.
   */
  async function fetchResults() {
    if (!currentSearchQueryId) return;
    isLoading = true;

    try {
      const skip = (currentPage - 1) * RESULTS_PER_PAGE;
      const apiUrl = new URL(`${config.BACKEND_URL}/v1/search/results`);
      apiUrl.searchParams.set('searchQueryId', currentSearchQueryId);
      apiUrl.searchParams.set('skip', skip.toString());
      apiUrl.searchParams.set('limit', RESULTS_PER_PAGE.toString());

      const response = await authenticatedFetch(apiUrl.toString(), {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
      });

      if (!response.ok) {
        throw new Error(`Search failed: ${response.statusText}`);
      }

      const data: ApiSearchResponse = await response.json();
      searchResults = data.results.map(mapApiResultToDisplay);
      totalResults = data.pagination.total;
      totalPages = Math.ceil(totalResults / RESULTS_PER_PAGE);

      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      console.error('Search error:', error);
      toast.error(
        error instanceof Error ? error.message : 'Failed to perform search',
      );
      searchResults = [];
      totalResults = 0;
      totalPages = 1;
    } finally {
      isLoading = false;
    }
  }

  /**
   * restoreSearch - Rebuilds the page from a saved search on a hard refresh
   * or shared link (qpjOXRxe): its query and every selection come from the
   * record, then that page of results, its summary (replayed if it already
   * exists) and, if the agent already answered it, the stored answer.
   */
  async function restoreSearch(id: string, page: number) {
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/search-query/${encodeURIComponent(id)}`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );
      if (!response.ok) {
        throw new Error('That search could not be found.');
      }
      const data = await response.json();
      const query = data.result.query ?? {};

      searchInput = query.q ?? '';
      searchQuery = query.q ?? '';
      selectedEmbeddingConfigId = query.embeddingConfigId ?? '';
      selectedRerankConfigId = query.rerankConfigId ?? '';
      selectedRagConfigId = query.ragConfigId ?? '';
      selectedAgentConfigId = query.agentConfigId ?? '';
      selectedCitationConfigId = query.citationConfigId ?? '';
      selectedIntegrationIds = query.inUserIntegrationIds ?? [];
      currentSearchQueryId = data.result.id;
      currentSearchAgentConfigId = query.agentConfigId ?? null;
      currentPage = page;
      hasSearched = true;
    } catch (error) {
      console.error('Failed to restore search:', error);
      toast.error(
        error instanceof Error ? error.message : 'Failed to restore search',
      );
      return false;
    }

    fetchSummary();
    restoreAgentAnswer();
    await fetchResults();
    return true;
  }

  // Replays the agent's stored answer when the restored search has one.
  // Never starts a new run: the agent stays opt-in.
  async function restoreAgentAnswer() {
    if (!currentSearchQueryId || !currentSearchAgentConfigId) return;
    try {
      const params = new URLSearchParams({
        inSearchQueryIds: currentSearchQueryId,
        limit: '1',
      });
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/agent-output?${params.toString()}`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );
      if (!response.ok) return;
      const data = await response.json();
      if (data.results?.[0]?.output) {
        runAgent();
      }
    } catch (error) {
      console.error('Failed to check for a stored agent answer:', error);
    }
  }

  // lifecycle

  onMount(async () => {
    const { searchQueryId, page } = readRouteState();

    // Reopen the content sidebar before anything rewrites the URL, so
    // writeSearchUrl keeps its id (z8HBGUFF).
    applyRouteSidebar();

    // A restored search defines every selection itself, including "off"
    // ones, so the user's saved defaults must not be applied on top of it.
    // A fresh, un-searched load still gets the saved defaults. See Trello
    // Vsx8CxS3/0paoXnYb.
    organizations.load({ quiet: true });
    filterOptionsReady = fetchFilterOptions({
      skipRagDefault: !!searchQueryId,
      skipEmbeddingDefault: !!searchQueryId,
      skipRerankDefault: !!searchQueryId,
      skipCitationDefault: !!searchQueryId,
    });
    await filterOptionsReady;

    if (searchQueryId) {
      await restoreSearch(searchQueryId, page);
    }
  });

  /** The search, page and open content the address asks for */
  function readRouteState() {
    const pageNum = parseInt(getLiveRouteParam('page') ?? '', 10);
    return {
      searchQueryId: getLiveRouteParam('searchQueryId'),
      page: !isNaN(pageNum) && pageNum > 0 ? pageNum : 1,
      userIntegrationContentId: getLiveRouteParam('userIntegrationContentId'),
    };
  }

  /** Opens or closes the content sidebar to match the address */
  function applyRouteSidebar() {
    const { userIntegrationContentId } = readRouteState();
    if (userIntegrationContentId) {
      if (
        !contentSidebarOpen ||
        contentSidebarContentId !== userIntegrationContentId
      ) {
        openContentSidebar(
          { id: userIntegrationContentId, title: '' },
          { restoring: true },
        );
      }
    } else if (contentSidebarOpen) {
      contentSidebarOpen = false;
      contentSidebarContentId = null;
    }
  }

  // Back, forward, an edited address and the sidebar's Search link show what
  // the address asks for. svelte-spa-router keeps this page mounted when only
  // the querystring changes, so onMount never runs again for these.
  // writeSearchUrl writes with history.pushState, which fires no event, so a
  // search the user just ran never comes back through here. See Trello
  // bINMK7st and JdxZUjj2.
  $effect(() =>
    followRouteQuery(async () => {
      const { searchQueryId, page } = readRouteState();
      applyRouteSidebar();

      if (!searchQueryId) {
        // #/search with nothing after it: the empty "new search" state
        if (hasSearched) {
          resetToNewSearch();
        }
        return;
      }

      if (searchQueryId !== currentSearchQueryId) {
        // A different saved search: load it as a reload would
        await filterOptionsReady;
        resetAgentState();
        activeAnswerTab = 'summary';
        await restoreSearch(searchQueryId, page);
        return;
      }

      if (page !== currentPage) {
        currentPage = page;
        fetchResults();
      }
    }),
  );
</script>

<Toaster />

<div class="bg-background min-h-screen">
  {#if !hasSearched}
    <!-- Initial State: Centered Search -->
    <div class="flex min-h-screen items-center justify-center px-4">
      <div class="w-full max-w-2xl">
        <!-- Search Bar -->
        <div class="flex gap-0">
          <Input
            type="search"
            bind:value={searchInput}
            onkeydown={handleSearchKeydown}
            placeholder="Search..."
            aria-label="Search query"
            class="flex-1 rounded-r-none border-r-0"
          />
          <Button
            onclick={handleSearchClick}
            aria-label="Search"
            class="rounded-l-none px-6"
          >
            <Search />
          </Button>
        </div>

        <!-- Advanced options toggle (Trello 5Jln7nLD) -->
        {#if hasAdvancedOptions}
          <div class="mt-2 flex justify-center">
            <Button
              variant="ghost"
              size="sm"
              class="text-muted-foreground gap-1 text-xs"
              onclick={() => (showAdvancedOptions = !showAdvancedOptions)}
            >
              <ChevronDown
                class="size-3 transition-transform {showAdvancedOptions
                  ? 'rotate-180'
                  : ''}"
              />
              {showAdvancedOptions ? 'Hide' : 'Show'} Advanced Options
            </Button>
          </div>
        {/if}

        <!-- Filters (advanced options) -->
        {#if showAdvancedOptions}
          <div class="mt-2 flex flex-wrap justify-center gap-2">
            {#if embeddingConfigs.length > 0}
              <div class="flex flex-col gap-1">
                <Label class="text-muted-foreground text-xs font-normal"
                  >Embedding Model</Label
                >
                <Select
                  type="single"
                  value={selectedEmbeddingConfigId}
                  onValueChange={(v) => handleEmbeddingConfigChange(v)}
                >
                  <SelectTrigger class="w-56" aria-label="Embedding config">
                    {embeddingConfigTriggerLabel()}
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="" label="Do not use Vector Search" />
                    {#each embeddingConfigs as c}
                      <SelectItem
                        value={c.id}
                        label={embeddingConfigLabel(c)}
                      />
                    {/each}
                  </SelectContent>
                </Select>
              </div>
            {/if}

            {#if ragConfigs.length > 0}
              <div class="flex flex-col gap-1">
                <Label class="text-muted-foreground text-xs font-normal"
                  >Summary Model</Label
                >
                <Select
                  type="single"
                  value={selectedRagConfigId}
                  onValueChange={(v) => handleRagConfigChange(v)}
                >
                  <SelectTrigger class="w-56" aria-label="Summary config">
                    {ragConfigTriggerLabel()}
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="" label="No Summary" />
                    {#each ragConfigs as c}
                      <SelectItem value={c.id} label={ragConfigLabel(c)} />
                    {/each}
                  </SelectContent>
                </Select>
              </div>
            {/if}

            {#if rerankConfigs.length > 0}
              <div class="flex flex-col gap-1">
                <Label class="text-muted-foreground text-xs font-normal"
                  >Reranker</Label
                >
                <Select
                  type="single"
                  value={selectedRerankConfigId}
                  onValueChange={(v) => handleRerankConfigChange(v)}
                >
                  <SelectTrigger class="w-56" aria-label="Rerank config">
                    {rerankConfigTriggerLabel()}
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="" label="No Rerank" />
                    {#each rerankConfigs as c}
                      <SelectItem value={c.id} label={rerankConfigLabel(c)} />
                    {/each}
                  </SelectContent>
                </Select>
              </div>
            {/if}

            {#if citationConfigs.length > 0}
              <div class="flex flex-col gap-1">
                <Label class="text-muted-foreground text-xs font-normal"
                  >Citations</Label
                >
                <Select
                  type="single"
                  value={selectedCitationConfigId}
                  onValueChange={(v) => handleCitationConfigChange(v)}
                >
                  <SelectTrigger class="w-56" aria-label="Citation config">
                    {citationConfigTriggerLabel()}
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="" label="No Citations" />
                    {#each citationConfigs as c}
                      <SelectItem value={c.id} label={citationConfigLabel(c)} />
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
                  type="multiple"
                  value={selectedIntegrationIds}
                  onValueChange={(v) => handleIntegrationFilterChange(v)}
                >
                  <SelectTrigger class="w-56" aria-label="Integration filter">
                    {selectedIntegrationIds.length > 0
                      ? `${selectedIntegrationIds.length} integration${selectedIntegrationIds.length === 1 ? '' : 's'} selected`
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
          </div>
        {/if}
      </div>
    </div>
  {:else}
    <!-- Results State: Top Search + Results -->
    <div class="text-foreground mx-auto max-w-4xl p-6">
      <!-- Search Bar at Top -->
      <div class="mb-2 flex gap-0">
        <Input
          type="search"
          bind:value={searchInput}
          onkeydown={handleSearchKeydown}
          placeholder="Search..."
          aria-label="Search query"
          class="flex-1 rounded-r-none border-r-0"
        />
        <Button
          onclick={handleSearchClick}
          aria-label="Search"
          class="rounded-l-none px-6"
        >
          <Search />
        </Button>
      </div>

      <!-- Advanced options toggle (Trello 5Jln7nLD) -->
      {#if hasAdvancedOptions}
        <div class="mb-2 flex">
          <Button
            variant="ghost"
            size="sm"
            class="text-muted-foreground gap-1 text-xs"
            onclick={() => (showAdvancedOptions = !showAdvancedOptions)}
          >
            <ChevronDown
              class="size-3 transition-transform {showAdvancedOptions
                ? 'rotate-180'
                : ''}"
            />
            {showAdvancedOptions ? 'Hide' : 'Show'} Advanced Options
          </Button>
        </div>
      {/if}

      <!-- Filters (advanced options) -->
      {#if showAdvancedOptions}
        <div class="mb-4 flex flex-wrap gap-2">
          {#if embeddingConfigs.length > 0}
            <div class="flex flex-col gap-1">
              <Label class="text-muted-foreground text-xs font-normal"
                >Embedding Model</Label
              >
              <Select
                type="single"
                value={selectedEmbeddingConfigId}
                onValueChange={(v) => handleEmbeddingConfigChange(v)}
              >
                <SelectTrigger class="w-56" aria-label="Embedding config">
                  {embeddingConfigTriggerLabel()}
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="" label="Do not use Vector Search" />
                  {#each embeddingConfigs as c}
                    <SelectItem value={c.id} label={embeddingConfigLabel(c)} />
                  {/each}
                </SelectContent>
              </Select>
            </div>
          {/if}

          {#if ragConfigs.length > 0}
            <div class="flex flex-col gap-1">
              <Label class="text-muted-foreground text-xs font-normal"
                >Summary Model</Label
              >
              <Select
                type="single"
                value={selectedRagConfigId}
                onValueChange={(v) => handleRagConfigChange(v)}
              >
                <SelectTrigger class="w-56" aria-label="Summary config">
                  {ragConfigTriggerLabel()}
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="" label="No Summary" />
                  {#each ragConfigs as c}
                    <SelectItem value={c.id} label={ragConfigLabel(c)} />
                  {/each}
                </SelectContent>
              </Select>
            </div>
          {/if}

          {#if rerankConfigs.length > 0}
            <div class="flex flex-col gap-1">
              <Label class="text-muted-foreground text-xs font-normal"
                >Reranker</Label
              >
              <Select
                type="single"
                value={selectedRerankConfigId}
                onValueChange={(v) => handleRerankConfigChange(v)}
              >
                <SelectTrigger class="w-56" aria-label="Rerank config">
                  {rerankConfigTriggerLabel()}
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="" label="No Rerank" />
                  {#each rerankConfigs as c}
                    <SelectItem value={c.id} label={rerankConfigLabel(c)} />
                  {/each}
                </SelectContent>
              </Select>
            </div>
          {/if}

          {#if citationConfigs.length > 0}
            <div class="flex flex-col gap-1">
              <Label class="text-muted-foreground text-xs font-normal"
                >Citations</Label
              >
              <Select
                type="single"
                value={selectedCitationConfigId}
                onValueChange={(v) => handleCitationConfigChange(v)}
              >
                <SelectTrigger class="w-56" aria-label="Citation config">
                  {citationConfigTriggerLabel()}
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="" label="No Citations" />
                  {#each citationConfigs as c}
                    <SelectItem value={c.id} label={citationConfigLabel(c)} />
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
                type="multiple"
                value={selectedIntegrationIds}
                onValueChange={(v) => handleIntegrationFilterChange(v)}
              >
                <SelectTrigger class="w-56" aria-label="Integration filter">
                  {selectedIntegrationIds.length > 0
                    ? `${selectedIntegrationIds.length} integration${selectedIntegrationIds.length === 1 ? '' : 's'} selected`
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
        </div>
      {/if}

      <!-- Answer Card - tabbed between a passive, auto-running Summary
           and an opt-in Agent run (see fetchSummary/runAgent). Tabs
           only toggle which card is visible - they never affect either
           one's underlying state. A summary keeps streaming and an
           agent run keeps streaming/accumulating regardless of which
           tab is active; switching back just re-shows whatever has
           already happened. -->
      <!-- Summary and agent answers belong to the search as a whole, so
           they only show with page 1 (qpjOXRxe). Paging away and back
           keeps them without regenerating. -->
      {#if (showSummary || showAgent) && currentPage === 1}
        <Tabs bind:value={activeAnswerTab} class="mb-6">
          <TabsList>
            {#if showSummary}
              <TabsTrigger value="summary">Summary</TabsTrigger>
            {/if}
            {#if showAgent}
              <TabsTrigger value="agent">Agent</TabsTrigger>
            {/if}
          </TabsList>

          {#if showSummary}
            <TabsContent value="summary">
              <div
                class="bg-muted rounded-lg p-4"
                aria-busy={isSummaryLoading}
                aria-live="polite"
              >
                {#if isSummaryLoading && !summaryText}
                  <div class="space-y-2">
                    <Skeleton class="h-4 w-full" />
                    <Skeleton class="h-4 w-5/6" />
                    <Skeleton class="h-4 w-2/3" />
                  </div>
                {:else if summaryText}
                  <div class="text-foreground text-sm leading-relaxed">
                    <Markdown text={summaryText} />
                  </div>
                  <CitedSources
                    sources={summarySources}
                    {integrationCatalog}
                    onOpenContent={openContentSidebar}
                  />
                {:else if !selectedRagConfigId}
                  <p class="text-muted-foreground text-sm">
                    No Summary Generated
                  </p>
                {:else}
                  <p class="text-muted-foreground text-sm">
                    No summary available.
                  </p>
                {/if}
              </div>
            </TabsContent>
          {/if}

          {#if showAgent}
            <TabsContent value="agent">
              <div
                class="bg-muted rounded-lg p-4"
                aria-busy={isAgentRunning}
                aria-live="polite"
              >
                {#if !hasAgentRun}
                  <div class="flex flex-wrap items-end gap-2">
                    {#if agentConfigs.length > 0}
                      <div class="flex flex-col gap-1">
                        <Label class="text-muted-foreground text-xs font-normal"
                          >Agent Model</Label
                        >
                        <Select
                          type="single"
                          value={selectedAgentConfigId}
                          onValueChange={(v) => (selectedAgentConfigId = v)}
                        >
                          <SelectTrigger class="w-56" aria-label="Agent config">
                            {agentConfigs.find(
                              (c) => c.id === selectedAgentConfigId,
                            )
                              ? agentConfigLabel(
                                  agentConfigs.find(
                                    (c) => c.id === selectedAgentConfigId,
                                  )!,
                                )
                              : 'Agent config'}
                          </SelectTrigger>
                          <SelectContent>
                            {#each agentConfigs as c}
                              <SelectItem
                                value={c.id}
                                label={agentConfigLabel(c)}
                              />
                            {/each}
                          </SelectContent>
                        </Select>
                      </div>
                    {/if}
                    <Button
                      onclick={runAgent}
                      disabled={!selectedAgentConfigId}
                    >
                      Ask an Agent
                    </Button>
                  </div>
                {:else if isAgentRunning && agentEvents.length === 0}
                  <div class="space-y-2">
                    <Skeleton class="h-4 w-full" />
                    <Skeleton class="h-4 w-5/6" />
                    <Skeleton class="h-4 w-2/3" />
                  </div>
                {:else}
                  <AgentTrace
                    events={agentEvents}
                    {integrationCatalog}
                    onOpenContent={openContentSidebar}
                  />
                {/if}
              </div>
            </TabsContent>
          {/if}

          <p class="text-muted-foreground text-xs">
            AI can hallucinate, but you know this already, you’ve used it.
          </p>
        </Tabs>
      {/if}

      <!-- Loading State: Skeleton Loaders -->
      {#if isLoading}
        <div class="space-y-6" aria-busy="true" aria-live="polite">
          {#each Array(3) as _, i}
            <div class="space-y-2">
              <!-- Title skeleton -->
              <Skeleton class="h-6 w-3/4" />
              <!-- URL skeleton -->
              <Skeleton class="h-4 w-1/2" />
              <!-- Body skeleton lines -->
              <Skeleton class="h-4 w-full" />
              <Skeleton class="h-4 w-5/6" />
              <!-- Source skeleton -->
              <Skeleton class="h-4 w-1/4" />
            </div>
          {/each}
        </div>

        <!-- No Results -->
      {:else if searchResults.length === 0}
        <div class="py-12 text-center">
          <p class="text-muted-foreground text-lg">
            No results found for "<span class="text-foreground"
              >{searchQuery}</span
            >"
          </p>
          <p class="text-muted-foreground mt-2 text-sm">
            Try different keywords
          </p>
        </div>

        <!-- Results -->
      {:else}
        <p class="text-muted-foreground mb-4 text-sm">
          {totalResults.toLocaleString()}
          {totalResults === 1 ? 'result' : 'results'}
        </p>

        <div class="space-y-6">
          {#each searchResults as result (result.id)}
            <div class="group">
              <!-- Title (clickable) - external opens content.source as a
                   real link; internal opens the content sidebar instead,
                   since content.source isn't a usable URL for this
                   integration (e.g. FTP's raw remote file path). Driven
                   by the integration manifest's own `display` field, not
                   an if-statement on domain/name here. -->
              {#if result.display === 'internal'}
                <button
                  type="button"
                  onclick={() => openContentSidebar(result)}
                  class="text-primary mb-1 block cursor-pointer text-xl hover:underline"
                >
                  {result.title}
                </button>
              {:else}
                <a
                  href={`${result.url}`}
                  target="_blank"
                  class="text-primary visited:text-primary/70 mb-1 block cursor-pointer text-xl hover:underline"
                >
                  {result.title}
                </a>
              {/if}

              <!-- URL - break-all since a long unbroken URL (e.g. a Gmail
                   message id) has no natural break points and would
                   otherwise overflow its container instead of wrapping. -->
              <div class="text-muted-foreground mb-2 text-sm break-all">
                {result.url}
              </div>

              <!-- Body/Snippet - break-all since raw email/content bodies
                   routinely embed unbroken tracking/unsubscribe URLs
                   inline, same risk as the source URL above. -->
              <p class="text-foreground mb-2 text-sm leading-relaxed break-all">
                {result.body}
              </p>

              <!-- Source line with icon and name -->
              <div class="flex items-center gap-2">
                <span class="text-muted-foreground text-sm">Source:</span>
                <img
                  src={result.icon}
                  alt=""
                  class="h-4 w-4 rounded"
                  onerror={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display =
                      'none';
                  }}
                />
                <span class="text-muted-foreground text-sm"
                  >{result.source}</span
                >
              </div>
            </div>
          {/each}
        </div>

        <!-- Pagination -->
        {#if searchResults.length > 0 && totalPages > 1}
          <nav
            class="mx-auto mt-8 flex w-full justify-center"
            aria-label="pagination"
          >
            <PaginationContent>
              <Button
                variant="ghost"
                size="default"
                class="gap-1 px-2.5"
                onclick={() => handlePaginationClick(currentPage - 1)}
                disabled={currentPage === 1}
                aria-label="Go to previous page"
              >
                <span class="hidden sm:block">Previous</span>
              </Button>

              {#each Array(totalPages) as _, i}
                {#if i + 1 === 1 || i + 1 === totalPages || (i + 1 >= currentPage - 1 && i + 1 <= currentPage + 1)}
                  <Button
                    variant={currentPage === i + 1 ? 'outline' : 'ghost'}
                    size="icon"
                    onclick={() => handlePaginationClick(i + 1)}
                    aria-current={currentPage === i + 1 ? 'page' : undefined}
                  >
                    {i + 1}
                  </Button>
                {:else if i + 1 === currentPage - 2 || i + 1 === currentPage + 2}
                  <PaginationEllipsis />
                {/if}
              {/each}

              <Button
                variant="ghost"
                size="default"
                class="gap-1 px-2.5"
                onclick={() => handlePaginationClick(currentPage + 1)}
                disabled={currentPage === totalPages}
                aria-label="Go to next page"
              >
                <span class="hidden sm:block">Next</span>
              </Button>
            </PaginationContent>
          </nav>
        {:else}
          <div class="py-12 text-center">
            <p class="text-muted-foreground text-lg">
              No additional pages for "<span class="text-foreground"
                >{searchQuery}</span
              >"
            </p>
          </div>
        {/if}
      {/if}
    </div>
  {/if}
</div>

<!-- Content sidebar for "display: internal" results - see
     openContentSidebar. Lives at the page root, not inside the results
     list, so it isn't torn down by pagination/search state changes. -->
<Sheet
  bind:open={contentSidebarOpen}
  onOpenChange={(open) => {
    if (!open) {
      contentSidebarContentId = null;
      updateRouteQuery({ userIntegrationContentId: null });
    }
  }}
>
  <SheetContent class="w-full gap-0 sm:w-1/2 sm:max-w-none">
    <SheetHeader>
      <SheetTitle class="break-all">
        {contentSidebarLoading ? 'Loading…' : contentSidebarTitle}
      </SheetTitle>
    </SheetHeader>
    <div class="overflow-y-auto p-4 pt-0">
      {#if contentSidebarLoading}
        <div class="space-y-2">
          <Skeleton class="h-4 w-full" />
          <Skeleton class="h-4 w-5/6" />
          <Skeleton class="h-4 w-2/3" />
        </div>
      {:else if contentSidebarError}
        <p class="text-destructive text-sm">{contentSidebarError}</p>
      {:else}
        <p class="text-foreground text-sm whitespace-pre-wrap">
          {contentSidebarBody}
        </p>
      {/if}
    </div>
    <SheetFooter>
      <SheetClose>
        {#snippet child({ props })}
          <Button {...props} variant="outline">Close</Button>
        {/snippet}
      </SheetClose>
    </SheetFooter>
  </SheetContent>
</Sheet>
