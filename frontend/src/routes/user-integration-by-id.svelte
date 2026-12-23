<script lang="ts">
  import type { ContentFields } from '$lib/content';
  import type {
    IntegrationFormData,
    IntegrationFormField,
  } from '$lib/integration-form';
  import { onMount } from 'svelte';
  import {
    followRouteQuery,
    getLiveRouteParam,
    updateRouteQuery,
  } from '$lib/url';
  import { toast } from 'svelte-sonner';
  import {
    ArrowLeft,
    AlertTriangle,
    RefreshCw,
    Play,
    DownloadCloud,
    Link2,
    ExternalLink,
    FileText,
    Pencil,
    Check,
    X,
    Settings,
    Unlink,
  } from 'lucide-svelte';

  import { Card } from '$lib/components/ui/card';
  import IntegrationTeams from '$lib/components/IntegrationTeams.svelte';
  import { Button } from '$lib/components/ui/button';
  import IconButton from '$lib/components/IconButton.svelte';
  import { Input } from '$lib/components/ui/input';
  import { Checkbox } from '$lib/components/ui/checkbox';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import { Separator } from '$lib/components/ui/separator';
  import {
    Tabs,
    TabsList,
    TabsTrigger,
    TabsContent,
  } from '$lib/components/ui/tabs';
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
  } from '$lib/components/ui/select';
  import { Toaster } from '$lib/components/ui/sonner';
  import * as Dialog from '$lib/components/ui/dialog';
  import * as AlertDialog from '$lib/components/ui/alert-dialog';
  import {
    Sheet,
    SheetClose,
    SheetContent,
    SheetFooter,
    SheetHeader,
    SheetTitle,
  } from '$lib/components/ui/sheet';
  import * as Tooltip from '$lib/components/ui/tooltip';
  import {
    PaginationContent,
    PaginationEllipsis,
  } from '$lib/components/ui/pagination';
  import * as Pagination from '$lib/components/ui/pagination';
  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';
  import DynamicIntegrationForm from '$lib/components/integration/DynamicIntegrationForm.svelte';
  import { getIntegrationStatusBadge } from '$lib/integration-status';
  import IntegrationAvailabilityNotice from '$lib/components/IntegrationAvailabilityNotice.svelte';
  import IntegrationManifestNotice from '$lib/components/IntegrationManifestNotice.svelte';
  import type {
    IntegrationAvailability,
    IntegrationNotice,
  } from '$lib/integration-availability';

  // Shared warning shown before ANY attach action, from either direction
  // (this page, or the embedding-config page's mirror "Attach
  // Integrations" flow) - same text either way, see embedding-config.svelte.
  const ATTACH_REINDEX_WARNING =
    'Attaching an embeddingConfig will reindex this integration. That may take some time.';

  // Props - route params from svelte-spa-router
  let { params = { id: '' } }: { params: { id: string } } = $props();

  // TypeScript Interfaces
  interface UserIntegration {
    id: string;
    userId: string;
    integrationDomain: string;
    name: string | null;
    config: Record<string, unknown> | null;
    syncStatus: 'active' | 'paused' | 'error' | 'reauth_required';
    lastSyncAt: string | null;
    nextSyncAt: string | null;
    pollIntervalMinutes: number;
    // Manifest-declared, non-redacted credential values (m63qIzLZ) - prefill
    // source for Edit Settings. Redacted fields are never included.
    credentials?: Record<string, unknown>;
    // Redacted fields (password / "redacted": true) that hold a saved value.
    redacted?: string[];
    createdAt: string;
    updatedAt: string;
  }

  interface IntegrationManifest {
    integrationDomain: string;
    name: string;
    description: string;
    version: string;
    author: string;
    // 'external' = content.source is a browsable URL; 'internal' = no real URL,
    // show the content in a sheet instead (sZYLN4YC).
    display?: 'external' | 'internal';
    // The manifest's setup field definitions, reused to render the reconfigure
    // form (5ts2akbI). Same shape the create flow consumes.
    controlFlow?: IntegrationFormField[];
    // Whether it can run on this install (the backend's checkAvailability()).
    availability?: IntegrationAvailability;
    // Optional note from the manifest, e.g. "For testing only".
    notice?: IntegrationNotice;
    // How it signs in: OAuth is fixed by re-authenticating, credentials
    // (a token or password) by updating them in Edit Settings
    authType?: 'oauth' | 'credentials';
  }

  interface UserIntegrationContent {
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

  interface ContentDisplayItem {
    id: string;
    title: string;
    subtitle: string;
    body: string;
    icon: string;
    source: string;
    timestamp: string;
  }

  interface EmbeddingConfigResult {
    id: string;
    provider: string;
    name: string | null;
    model: string | null;
    dimension: number | null;
  }

  interface UserIntegrationEmbeddingConfigResult {
    id: string;
    userIntegrationId: string;
    embeddingConfigId: string;
  }

  // Constants
  const ITEMS_PER_PAGE = 10;

  const INTEGRATION_INFO: Record<string, { icon: string; name: string }> = {
    gmail: { icon: '📧', name: 'Gmail' },
    'google-calendar': { icon: '📅', name: 'Google Calendar' },
    slack: { icon: '💬', name: 'Slack' },
    'google-drive': { icon: '📄', name: 'Google Drive' },
    'hello-world': { icon: '👋', name: 'Hello World' },
    crawler: { icon: '🌐', name: 'Crawler' },
    ftp: { icon: '📁', name: 'FTP' },
  };

  // Helper to get integration icon URL
  function getIntegrationIconUrl(domain: string): string {
    return `${config.BACKEND_URL}/v1/integration/${domain}/icon.png`;
  }

  // Loading states
  let isLoadingIntegration = $state(true);
  let isLoadingContent = $state(true);
  let isLoadingManifest = $state(true);
  let isFetchingReauth = $state(false);
  // Signed-in user. Re-authenticating connects the clicker's own account, so
  // only the integration's owner may do it.
  let me = $state<string | null>(null);

  // Data states
  let userIntegration = $state<UserIntegration | null>(null);
  const isOwner = $derived(
    !!userIntegration && !!me && userIntegration.userId === me,
  );
  let manifest = $state<IntegrationManifest | null>(null);
  const signsInWithOAuth = $derived(manifest?.authType === 'oauth');
  let contentItems = $state<UserIntegrationContent[]>([]);

  // Whether this integration's content has a browsable source. From the
  // manifest's `display` field, same source of truth the search UI uses
  // (sZYLN4YC): 'external' renders the source as a link; 'internal' content
  // has no real URL, so it opens in a sheet instead of a dead link.
  const isInternalDisplay = $derived(
    (manifest?.display ?? 'external') === 'internal',
  );

  let contentSheetOpen = $state(false);
  let contentSheetItem = $state<UserIntegrationContent | null>(null);

  function openContentSheet(item: UserIntegrationContent) {
    contentSheetItem = item;
    contentSheetOpen = true;
  }

  // Pagination states
  let currentPage = $state(1);
  let totalPages = $state(1);
  let totalItems = $state(0);

  // Error state
  let error = $state<string | null>(null);

  // Polling interval state
  let pollIntervalMinutes = $state<number>(15);
  let isSavingPollInterval = $state(false);

  // Rename state
  let isEditingName = $state(false);
  let editingName = $state('');
  let isSavingRename = $state(false);

  let isUpdatingSyncStatus = $state(false);
  // Which of the top cards (details / sync / search) is shown - they're tabs
  // now instead of stacked cards, like Summary/Agent on search. Trello GEZJ9CTq.
  let activeTopTab = $state<'details' | 'sync' | 'search'>('details');

  // Pause/resume polling by writing sync_status. Only active/paused are
  // user-settable here; error/reauth_required are managed by the backend.
  async function handleSyncStatusChange(value: string) {
    if (!userIntegration || value === userIntegration.syncStatus) return;
    isUpdatingSyncStatus = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-integration/${userIntegration.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ syncStatus: value }),
        },
      );
      if (!response.ok) throw new Error('Failed to update sync status');
      const data = await response.json();
      userIntegration.syncStatus = data.result.syncStatus;
      toast.success('Updated', {
        description: `Polling ${value === 'paused' ? 'paused' : 'resumed'}.`,
      });
    } catch (error) {
      console.error('Failed to update sync status:', error);
      toast.error('Error', {
        description: 'Failed to update sync status. Please try again.',
      });
    } finally {
      isUpdatingSyncStatus = false;
    }
  }

  interface AttachedEmbeddingConfig {
    attachment: UserIntegrationEmbeddingConfigResult;
    details: EmbeddingConfigResult | null;
  }

  // Embedding config attachment state - one integration can have multiple
  // attachments (see the composite unique index on userIntegrationId +
  // embeddingConfigId in UserIntegrationEmbeddingConfigEntity, which
  // only blocks attaching the *same* config twice). See Trello card
  // qyyudir6.
  let isLoadingAttachedConfig = $state(true);
  let attachments = $state<AttachedEmbeddingConfig[]>([]);
  let isReindexing = $state(false);

  // On-demand normal sync (HWv2Byly): runs the timer's `start` task now, so it
  // only picks up new content. No confirm dialog - it's the same thing the
  // schedule does anyway.
  let isSyncing = $state(false);

  // Force re-sync (re-pull everything from source). Gated behind a confirm
  // dialog because it re-fetches every item and can run for a long time.
  let isResyncing = $state(false);
  let isResyncDialogOpen = $state(false);

  // Reconfigure (edit the user-integration's settings) via the manifest-driven
  // setup form (5ts2akbI). editFormKey forces a fresh form mount each open so a
  // previous submit's state (and the form's internal isSubmitting) doesn't
  // carry over.
  let isEditSettingsOpen = $state(false);
  let editFormKey = $state(0);

  function openEditSettings() {
    editFormKey += 1;
    isEditSettingsOpen = true;
  }

  // Saved values the form starts from (kK9f4XWp). pollIntervalMinutes is a
  // first-class column, not a credential, so it's merged in for manifests
  // that expose it as a field.
  const editInitialValues = $derived<Record<string, unknown>>({
    ...(userIntegration?.credentials ?? {}),
    ...(userIntegration
      ? { pollIntervalMinutes: userIntegration.pollIntervalMinutes }
      : {}),
  });

  function sameValue(a: unknown, b: unknown): boolean {
    if (typeof a === 'boolean' || typeof b === 'boolean') {
      return String(a) === String(b);
    }
    return String(a ?? '') === String(b ?? '');
  }

  // Submit a settings edit. Only fields that differ from the saved values are
  // sent, so an untouched field (including a boolean showing its saved state)
  // is never rewritten. A blank field is never sent: for a redacted field it
  // means "keep the current secret" (the backend merges and ignores empties),
  // so secrets never need to round-trip to the browser.
  async function handleEditSettingsSubmit(formData: IntegrationFormData) {
    if (!userIntegration) return;
    const credentials: IntegrationFormData = {};
    let pollIntervalMinutes: number | undefined;
    const booleanFields = new Set(
      (manifest?.controlFlow ?? [])
        .filter((field) => field?.type === 'boolean')
        .map((field) => field.name),
    );
    for (const [key, value] of Object.entries(formData)) {
      if (value === '') continue;
      const saved = editInitialValues[key];
      if (saved === undefined && booleanFields.has(key)) {
        // Never saved: the form showed the manifest default, so only send
        // it if the user moved it off that default.
        const field = manifest?.controlFlow?.find((f) => f.name === key);
        if (sameValue(value, field?.default ?? false)) continue;
      } else if (sameValue(value, saved)) {
        continue;
      }
      // pollIntervalMinutes is a first-class column, not a credential - mirror
      // the create flow and lift it out of the credentials bag.
      if (key === 'pollIntervalMinutes') {
        const parsed = Number(value);
        if (!Number.isNaN(parsed)) pollIntervalMinutes = parsed;
        continue;
      }
      credentials[key] = value;
    }

    const body: {
      credentials?: IntegrationFormData;
      pollIntervalMinutes?: number;
    } = {};
    if (Object.keys(credentials).length > 0) body.credentials = credentials;
    if (pollIntervalMinutes !== undefined)
      body.pollIntervalMinutes = pollIntervalMinutes;

    if (Object.keys(body).length === 0) {
      toast.info('Nothing to update', {
        description: 'No settings were changed.',
      });
      isEditSettingsOpen = false;
      return;
    }

    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-integration/${userIntegration.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
      );
      if (!response.ok) throw new Error('Failed to update settings');
      const data = await response.json();
      // Reflect any non-secret fields the backend echoes back (e.g.
      // pollIntervalMinutes, config, name). Credentials stay redacted.
      if (data.result) {
        userIntegration = { ...userIntegration, ...data.result };
      }
      isEditSettingsOpen = false;
      toast.success('Settings updated', {
        description: 'Your changes have been saved.',
      });
    } catch (err) {
      toast.error('Failed to update settings', {
        description: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }

  // Attach-config picker + confirm-warning state. Paginated client-side
  // over a single fetch (not server skip/limit, unlike the mirror
  // picker on embedding-config.svelte) - this list is already filtered
  // down to configs not yet attached to this integration, so a
  // server-side total wouldn't match what's actually shown.
  const CONFIGS_PER_PAGE = 10;
  let isAttachDialogOpen = $state(false);
  let isLoadingAvailableConfigs = $state(false);
  let allAvailableConfigs = $state<EmbeddingConfigResult[]>([]);
  let configPickerPage = $state(1);
  let availableConfigs = $derived(
    allAvailableConfigs.slice(
      (configPickerPage - 1) * CONFIGS_PER_PAGE,
      configPickerPage * CONFIGS_PER_PAGE,
    ),
  );
  let configPickerTotalPages = $derived(
    Math.max(1, Math.ceil(allAvailableConfigs.length / CONFIGS_PER_PAGE)),
  );
  let selectedConfigsToAttach = $state<EmbeddingConfigResult[]>([]);
  let isAttaching = $state(false);

  // Detach confirmation (OSBgzaAx): the attachment being confirmed, if any.
  let attachmentToDetach = $state<AttachedEmbeddingConfig | null>(null);
  let isDetaching = $state(false);

  function attachedConfigName(item: AttachedEmbeddingConfig): string {
    return (
      item.details?.name ||
      item.details?.model ||
      item.details?.provider ||
      item.attachment.embeddingConfigId
    );
  }

  // Helper Functions

  function configDisplayName(c: EmbeddingConfigResult): string {
    return c.name || c.model || c.provider;
  }

  function isConfigSelected(id: string): boolean {
    return selectedConfigsToAttach.some((c) => c.id === id);
  }

  function toggleConfigSelected(c: EmbeddingConfigResult) {
    selectedConfigsToAttach = isConfigSelected(c.id)
      ? selectedConfigsToAttach.filter((x) => x.id !== c.id)
      : [...selectedConfigsToAttach, c];
  }

  function formatTimestamp(timestamp: string | null): string {
    if (!timestamp) return 'Unknown';

    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60)
      return `${diffMins} minute${diffMins > 1 ? 's' : ''} ago`;
    if (diffHours < 24)
      return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
    if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;

    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function formatRelativeTime(timestamp: string | null): string {
    if (!timestamp) return 'Unknown';

    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = date.getTime() - now.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);

    if (diffMins < 0) return 'Overdue';
    if (diffMins < 1) return 'Now';
    if (diffMins < 60) return `in ${diffMins} minute${diffMins > 1 ? 's' : ''}`;
    if (diffHours < 24)
      return `in ${diffHours} hour${diffHours > 1 ? 's' : ''}`;

    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  // The "next sync" line only means something while polling is active. For a
  // paused or reauth-required integration the scheduler never runs it, so a
  // countdown (or "Overdue") is misleading - show the state instead.
  function formatNextSync(u: {
    syncStatus: string;
    nextSyncAt: string | null;
  }): string {
    if (u.syncStatus === 'paused') return 'Paused';
    if (u.syncStatus === 'reauth_required') return 'Needs re-authentication';
    return u.nextSyncAt ? formatRelativeTime(u.nextSyncAt) : 'Not scheduled';
  }

  /**
   * Every integration now produces a consistent content shape
   * (title/summary/body/source/metadata - see
   * plans/user-integration-content-polymorphic.md), so no per-domain
   * branching is needed here anymore.
   */
  function formatContentItem(item: UserIntegrationContent): ContentDisplayItem {
    const integration = INTEGRATION_INFO[item.integrationDomain] || {
      icon: '📄',
      name: item.integrationDomain,
    };
    const content = item.content || {};

    return {
      id: item.id,
      title: content.title || item.externalId || 'Content Item',
      subtitle: content.source || '',
      body: (
        content.summary ||
        content.body ||
        item.searchableText ||
        'No content available'
      ).substring(0, 200),
      icon: integration.icon,
      source: userIntegration?.name || manifest?.name || integration.name,
      timestamp: formatTimestamp(item.externalTimestamp || item.createdAt),
    };
  }

  // API Functions

  async function fetchUserIntegration(id: string) {
    isLoadingIntegration = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-integration/${id}`,
        {},
      );

      if (!response.ok) {
        if (response.status === 403) {
          toast.error('You must be logged in to view this integration');
          window.location.href = '/#/login';
          return;
        }
        if (response.status === 404) {
          throw new Error('Integration not found');
        }
        throw new Error('Failed to load integration');
      }

      const data = await response.json();
      userIntegration = data.result;

      // Fetch manifest after we have the domain
      if (userIntegration) {
        await fetchManifest(userIntegration.integrationDomain);
      }
    } catch (err) {
      error = err instanceof Error ? err.message : 'Unknown error';
      toast.error(error);
    } finally {
      isLoadingIntegration = false;
    }
  }

  async function fetchManifest(domain: string) {
    isLoadingManifest = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/integration?inDomains[]=${domain}`,
        {},
      );

      if (response.ok) {
        const data = await response.json();
        manifest = data.results[0] || null;
      }
    } catch (err) {
      console.error('Failed to load manifest:', err);
      // Non-critical, continue without manifest
    } finally {
      isLoadingManifest = false;
    }
  }

  async function fetchContent(page: number = 1) {
    if (!userIntegration) return;

    isLoadingContent = true;
    try {
      const skip = (page - 1) * ITEMS_PER_PAGE;
      const url = new URL(`${config.BACKEND_URL}/v1/user-integration-content`);
      url.searchParams.set('inUserIntegrationIds[]', userIntegration.id);
      url.searchParams.set('skip', skip.toString());
      url.searchParams.set('limit', ITEMS_PER_PAGE.toString());
      // Newest first is the endpoint's default (externalTimestamp DESC,
      // NULLS LAST). This used to send `sort=-externalTimestamp`, which the
      // API never declared; it was silently stripped, and is a 400 now that
      // unknown params are rejected (cVrifxC4).

      const response = await authenticatedFetch(url.toString(), {});

      if (!response.ok) {
        throw new Error('Failed to load content');
      }

      const data = await response.json();
      contentItems = data.results;
      totalItems = data.pagination.total;
      totalPages = Math.ceil(totalItems / ITEMS_PER_PAGE);
      currentPage = page;
    } catch (err) {
      console.error('Failed to load content:', err);
      toast.error('Failed to load content items');
    } finally {
      isLoadingContent = false;
    }
  }

  function handlePageChange(newPage: number) {
    if (newPage < 1 || newPage > totalPages) return;
    updateRouteQuery({ page: newPage > 1 ? newPage : null });
    fetchContent(newPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleBackClick() {
    window.location.href = '/#/user-integration';
  }

  async function updatePollInterval() {
    if (!userIntegration) return;

    isSavingPollInterval = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-integration/${userIntegration.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pollIntervalMinutes }),
        },
      );

      if (!response.ok) {
        throw new Error('Failed to update polling interval');
      }

      const data = await response.json();
      userIntegration = data.result;

      toast.success('Poll interval updated', {
        description: `Integration will check for new content every ${pollIntervalMinutes} minutes`,
      });
    } catch (err) {
      toast.error('Failed to update interval', {
        description: err instanceof Error ? err.message : 'Unknown error',
      });
    } finally {
      isSavingPollInterval = false;
    }
  }

  function startRename() {
    if (!userIntegration) return;
    editingName = userIntegration.name || '';
    isEditingName = true;
  }

  function cancelRename() {
    isEditingName = false;
    editingName = '';
  }

  async function saveRename() {
    if (!userIntegration) return;

    isSavingRename = true;
    try {
      const trimmed = editingName.trim();
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-integration/${userIntegration.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: trimmed === '' ? null : trimmed }),
        },
      );

      if (!response.ok) {
        throw new Error('Failed to rename integration');
      }

      const data = await response.json();
      userIntegration = data.result;
      isEditingName = false;
      editingName = '';
    } catch (err) {
      toast.error('Failed to save the new name', {
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      isSavingRename = false;
    }
  }

  function handleRenameKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      saveRename();
    } else if (event.key === 'Escape') {
      cancelRename();
    }
  }

  // Embedding config attachment functions

  async function fetchAttachedConfig() {
    if (!userIntegration) return;

    isLoadingAttachedConfig = true;
    try {
      const url = new URL(
        `${config.BACKEND_URL}/v1/user-integration-embedding-config`,
      );
      url.searchParams.set('inUserIntegrationIds[]', userIntegration.id);
      const response = await authenticatedFetch(url.toString(), {});

      if (!response.ok) {
        throw new Error('Failed to load embedding config attachment');
      }

      const data = await response.json();
      const results: UserIntegrationEmbeddingConfigResult[] = data.results;

      attachments = await Promise.all(
        results.map(async (a) => {
          const configResponse = await authenticatedFetch(
            `${config.BACKEND_URL}/v1/embedding-config/${a.embeddingConfigId}`,
            {},
          );
          const details = configResponse.ok
            ? (await configResponse.json()).result
            : null;
          return { attachment: a, details };
        }),
      );
    } catch (err) {
      console.error('Failed to load embedding config attachment:', err);
    } finally {
      isLoadingAttachedConfig = false;
    }
  }

  async function handleOpenAttachDialog() {
    isAttachDialogOpen = true;
    selectedConfigsToAttach = [];
    configPickerPage = 1;
    isLoadingAvailableConfigs = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/embedding-config?limit=100`,
        {},
      );
      if (!response.ok) {
        throw new Error('Failed to load embedding configs');
      }
      const data = await response.json();
      const attachedIds = new Set(
        attachments.map((a) => a.attachment.embeddingConfigId),
      );
      allAvailableConfigs = data.results.filter(
        (c: EmbeddingConfigResult) => !attachedIds.has(c.id),
      );
    } catch (err) {
      toast.error('Failed to load embedding configs', {
        description: err instanceof Error ? err.message : 'Unknown error',
      });
    } finally {
      isLoadingAvailableConfigs = false;
    }
  }

  function handleSubmitAttachPicker() {
    if (selectedConfigsToAttach.length === 0) return;
    isAttachDialogOpen = false;
  }

  function handleCancelAttachConfirm() {
    selectedConfigsToAttach = [];
  }

  async function handleConfirmAttach() {
    if (!userIntegration || selectedConfigsToAttach.length === 0) return;

    isAttaching = true;
    try {
      const results = await Promise.all(
        selectedConfigsToAttach.map((c) =>
          authenticatedFetch(
            `${config.BACKEND_URL}/v1/user-integration-embedding-config`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                userIntegrationId: userIntegration!.id,
                embeddingConfigId: c.id,
              }),
            },
          ),
        ),
      );

      const failedCount = results.filter((r) => !r.ok).length;
      const succeededCount = results.length - failedCount;

      if (succeededCount > 0) {
        toast.success('Embedding config attached', {
          description: `Reindexing started for ${succeededCount} config${succeededCount === 1 ? '' : 's'} - this runs in the background.`,
        });
      }
      if (failedCount > 0) {
        toast.error('Some embedding configs failed to attach', {
          description: `${failedCount} of ${results.length} failed. Try again for those.`,
        });
      }

      selectedConfigsToAttach = [];
      await fetchAttachedConfig();
    } catch (err) {
      toast.error('Failed to attach embedding config', {
        description: err instanceof Error ? err.message : 'Unknown error',
      });
    } finally {
      isAttaching = false;
    }
  }

  async function handleConfirmDetach() {
    if (!attachmentToDetach || isDetaching) return;

    isDetaching = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-integration-embedding-config/${attachmentToDetach.attachment.id}`,
        { method: 'DELETE' },
      );
      if (!response.ok) {
        throw new Error('Failed to detach embedding config');
      }

      toast.success('Embedding config detached');
      attachmentToDetach = null;
      await fetchAttachedConfig();
    } catch (err) {
      toast.error('Failed to detach embedding config', {
        description: err instanceof Error ? err.message : 'Unknown error',
      });
    } finally {
      isDetaching = false;
    }
  }

  async function handleReindex() {
    if (!userIntegration || isReindexing) return;

    isReindexing = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-integration-embedding-config/reindex/${userIntegration.id}`,
        { method: 'POST' },
      );

      if (!response.ok) {
        throw new Error('Failed to reindex integration');
      }

      toast.success('Reindex started', {
        description: 'This runs in the background and may take a while.',
      });
    } catch (err) {
      toast.error('Failed to reindex integration', {
        description: err instanceof Error ? err.message : 'Unknown error',
      });
    } finally {
      isReindexing = false;
    }
  }

  async function handleSyncNow() {
    if (!userIntegration || isSyncing) return;
    isSyncing = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-integration/sync/${userIntegration.id}`,
        { method: 'POST' },
      );
      if (!response.ok) {
        throw new Error('Failed to start sync');
      }
      const data = await response.json();
      if (data.queued) {
        toast.success('Sync started', {
          description:
            'Yew Search is checking the source for new content now. This runs in the background.',
        });
      } else {
        toast.info('Already syncing', {
          description:
            'A sync for this integration is already queued or running.',
        });
      }
    } catch (err) {
      toast.error('Failed to start sync', {
        description: err instanceof Error ? err.message : 'Unknown error',
      });
    } finally {
      isSyncing = false;
    }
  }

  async function handleResync() {
    if (!userIntegration || isResyncing) return;

    // Close the confirm dialog immediately - the resync is fire-and-forget
    // (a background job) and the toast below is the confirmation, so there's
    // nothing to keep the modal open for.
    isResyncDialogOpen = false;
    isResyncing = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-integration/resync/${userIntegration.id}`,
        { method: 'POST' },
      );

      if (!response.ok) {
        throw new Error('Failed to start resync');
      }

      const data = await response.json();
      if (data.queued === false) {
        toast.info('Already resyncing', {
          description:
            'A resync for this integration is already queued or running.',
        });
      } else {
        toast.success('Resync started', {
          description:
            'Yew Search is re-pulling everything from the source. This runs in the background and may take a while.',
        });
      }
    } catch (err) {
      toast.error('Failed to start resync', {
        description: err instanceof Error ? err.message : 'Unknown error',
      });
    } finally {
      isResyncing = false;
    }
  }

  async function handleReauth() {
    if (!userIntegration || isFetchingReauth) return;

    isFetchingReauth = true;

    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-integration/${userIntegration.id}/reauth-url`,
        {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        },
      );

      if (!response.ok) {
        toast.error('Failed to get re-authentication URL', {
          description: 'Please try again later.',
        });
        return;
      }

      const data = await response.json();

      if (data.url) {
        // Redirect to OAuth URL
        window.location.href = data.url;
      } else {
        toast.error('Invalid response from server');
      }
    } catch (err) {
      console.error('Failed to get reauth URL:', err);
      toast.error('Failed to get re-authentication URL', {
        description: 'Please try again later.',
      });
    } finally {
      isFetchingReauth = false;
    }
  }

  // Lifecycle
  onMount(async () => {
    const id = params.id;

    if (!id) {
      error = 'No integration ID provided';
      toast.error(error);
      return;
    }

    // Check for OAuth success/error messages (redirects here after OAuth)
    const urlParams = new URLSearchParams(window.location.search);
    const success = urlParams.get('success');
    const errorParam = urlParams.get('error');
    const message = urlParams.get('message');

    if (success === 'true' && message) {
      toast.success('Success', {
        description: decodeURIComponent(message),
      });
      // Clean URL to remove query params (keep the ID in the path)
      window.history.replaceState({}, '', `/#/user-integration/${id}`);
    } else if (errorParam === 'true' && message) {
      toast.error('Error', {
        description: decodeURIComponent(message),
      });
      // Clean URL to remove query params
      window.history.replaceState({}, '', `/#/user-integration/${id}`);
    }

    const initialPage = routePage();

    try {
      const meResponse = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user/me`,
      );
      if (meResponse.ok) {
        me = (await meResponse.json()).result.id;
      }
    } catch (meError) {
      console.error('Failed to read the signed-in user:', meError);
    }

    await fetchUserIntegration(id);
    await fetchContent(initialPage);
    await fetchAttachedConfig();
  });

  /** The Recent Content page the address asks for */
  function routePage(): number {
    const pageNum = parseInt(getLiveRouteParam('page') ?? '', 10);
    return pageNum > 0 ? pageNum : 1;
  }

  // Back, forward and an edited address show the page the address asks for
  $effect(() =>
    followRouteQuery(() => {
      const page = routePage();
      if (userIntegration && page !== currentPage) {
        fetchContent(page);
      }
    }),
  );

  // Initialize poll interval from user integration
  $effect(() => {
    if (userIntegration) {
      pollIntervalMinutes = userIntegration.pollIntervalMinutes || 15;
    }
  });
</script>

<Toaster />

<div class="bg-background min-h-screen">
  <div class="text-foreground mx-auto max-w-4xl p-6">
    <!-- Back Button -->
    <IconButton
      label="Back to User Integrations"
      class="mb-6"
      onclick={handleBackClick}
    >
      <ArrowLeft class="h-4 w-4" />
    </IconButton>

    <!-- Error State -->
    {#if error && !isLoadingIntegration}
      <Card class="p-8 text-center">
        <h2 class="mb-4 text-xl font-bold">Integration Not Found</h2>
        <p class="text-muted-foreground mb-6">
          The integration you're looking for doesn't exist or you don't have
          permission to view it.
        </p>
        <IconButton label="Back to User Integrations" onclick={handleBackClick}>
          <ArrowLeft class="h-4 w-4" />
        </IconButton>
      </Card>
    {:else}
      <!-- Header Section -->
      {#if isLoadingIntegration || isLoadingManifest}
        <Skeleton class="mb-2 h-8 w-64" />
        <Skeleton class="mb-6 h-6 w-48" />
        <Skeleton class="mb-6 h-48 w-full" />
      {:else if userIntegration}
        {@const statusBadge = getIntegrationStatusBadge(
          userIntegration.syncStatus,
        )}
        {@const info = INTEGRATION_INFO[userIntegration.integrationDomain] || {
          icon: '📄',
          name: userIntegration.integrationDomain,
        }}

        <div class="mb-6">
          <div class="mb-2 flex items-center justify-between">
            {#if isEditingName}
              <div class="flex flex-1 items-center gap-3">
                <img
                  src={getIntegrationIconUrl(userIntegration.integrationDomain)}
                  alt={`${manifest?.name || info.name} icon`}
                  onerror={(e) => {
                    (e.currentTarget as HTMLImageElement).src =
                      '/images/icon.png';
                  }}
                  class="h-12 w-12 rounded"
                />
                <Input
                  bind:value={editingName}
                  placeholder={manifest?.name || info.name}
                  class="h-10 max-w-sm text-lg"
                  onkeydown={handleRenameKeydown}
                  autofocus
                />
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={isSavingRename}
                  onclick={saveRename}
                  aria-label="Save name"
                >
                  <Check class="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={isSavingRename}
                  onclick={cancelRename}
                  aria-label="Cancel"
                >
                  <X class="h-4 w-4" />
                </Button>
              </div>
            {:else}
              <h1 class="flex items-center gap-3 text-3xl font-bold">
                <img
                  src={getIntegrationIconUrl(userIntegration.integrationDomain)}
                  alt={`${manifest?.name || info.name} icon`}
                  onerror={(e) => {
                    (e.currentTarget as HTMLImageElement).src =
                      '/images/icon.png';
                  }}
                  class="h-12 w-12 rounded"
                />
                {userIntegration.name || manifest?.name || info.name}
                <Button
                  size="icon"
                  variant="ghost"
                  class="h-7 w-7"
                  onclick={startRename}
                  aria-label="Rename"
                >
                  <Pencil class="h-4 w-4" />
                </Button>
              </h1>
            {/if}
            <div class="flex items-center gap-2">
              <Select
                type="single"
                value={userIntegration.syncStatus}
                onValueChange={handleSyncStatusChange}
                disabled={isUpdatingSyncStatus}
              >
                <SelectTrigger
                  aria-label="Change sync status"
                  class="inline-flex h-auto w-auto items-center gap-1 rounded-full border-0 px-3 py-1 text-sm font-medium {statusBadge.classes}"
                >
                  {statusBadge.icon}
                  {statusBadge.text}
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active" label="Active" />
                  <SelectItem value="paused" label="Paused" />
                </SelectContent>
              </Select>
              <Tooltip.Provider>
                <Tooltip.Root>
                  <Tooltip.Trigger>
                    {#snippet child({ props })}
                      <Button
                        {...props}
                        variant="outline"
                        size="sm"
                        class="gap-2"
                        disabled={isSyncing}
                        onclick={handleSyncNow}
                      >
                        <Play class="h-4 w-4" />
                        {isSyncing ? 'Starting...' : 'Sync now'}
                      </Button>
                    {/snippet}
                  </Tooltip.Trigger>
                  <Tooltip.Content class="max-w-xs">
                    Checks the source for new content right now instead of
                    waiting for the next scheduled sync. Only fetches what's new
                    - use Resync to re-pull everything.
                  </Tooltip.Content>
                </Tooltip.Root>
              </Tooltip.Provider>
              <IconButton
                label="Resync"
                tooltip="Resync: re-pulls all data for this integration from its source, re-fetching every item even if Yew Search already has it (e.g. to pick up data a newer version of the integration now captures). Unlike Reindex, which only re-embeds what's already stored, this goes back out to the source."
                disabled={isResyncing}
                onclick={() => (isResyncDialogOpen = true)}
              >
                <DownloadCloud
                  class="h-4 w-4 {isResyncing ? 'animate-spin' : ''}"
                />
              </IconButton>
              <IconButton
                label="Edit Settings"
                tooltip="Edit Settings: change this integration's connection settings (the same fields used when you set it up). Leave a field blank to keep its current value."
                onclick={openEditSettings}
              >
                <Settings class="h-4 w-4" />
              </IconButton>
            </div>
          </div>
          <p class="text-muted-foreground">
            {manifest?.description || `Connected ${info.name} integration`}
          </p>
        </div>

        <IntegrationAvailabilityNotice availability={manifest?.availability} />
        <IntegrationManifestNotice notice={manifest?.notice} />

        <!-- Reauth Warning Banner -->
        {#if userIntegration.syncStatus === 'reauth_required'}
          <Card
            class="mb-6 border-yellow-200 bg-yellow-50 dark:border-yellow-800 dark:bg-yellow-950/20"
          >
            <div class="p-6">
              <div class="flex items-start gap-3">
                <AlertTriangle
                  class="mt-0.5 h-6 w-6 flex-shrink-0 text-yellow-600 dark:text-yellow-400"
                />
                <div class="flex-1">
                  <h3
                    class="mb-2 text-lg font-semibold text-yellow-900 dark:text-yellow-100"
                  >
                    {signsInWithOAuth
                      ? 'Re-authentication Required'
                      : 'Credentials Need Updating'}
                  </h3>
                  <p
                    class="mb-4 text-sm text-yellow-800 dark:text-yellow-200/90"
                  >
                    {#if signsInWithOAuth}
                      This integration requires re-authentication. Your
                      credentials may have expired or been revoked. Click the
                      button below to restore access and resume syncing.
                    {:else}
                      The saved credentials stopped working. They may have
                      expired, been revoked, or be missing a permission. Update
                      them to resume syncing.
                    {/if}
                  </p>
                  {#if isOwner && signsInWithOAuth}
                    <IconButton
                      label="Re-authenticate Integration"
                      onclick={handleReauth}
                      disabled={isFetchingReauth}
                      class="bg-yellow-600 hover:bg-yellow-700"
                    >
                      <RefreshCw
                        class="h-4 w-4 {isFetchingReauth ? 'animate-spin' : ''}"
                      />
                    </IconButton>
                  {:else if isOwner}
                    <IconButton
                      label="Update Credentials"
                      onclick={openEditSettings}
                      class="bg-yellow-600 hover:bg-yellow-700"
                    >
                      <Settings class="h-4 w-4" />
                    </IconButton>
                  {:else}
                    <!-- aria-disabled rather than disabled, so it still
                         gets hover and focus for the tooltip. -->
                    <IconButton
                      label={signsInWithOAuth
                        ? 'Re-authenticate Integration'
                        : 'Update Credentials'}
                      tooltip={signsInWithOAuth
                        ? 'Re-authentication can only be done by the user who set up the integration.'
                        : 'Only the user who set up the integration can update its credentials.'}
                      aria-disabled="true"
                      data-testid="reauth-owner-only"
                      class="cursor-not-allowed bg-yellow-600 hover:bg-yellow-600 aria-disabled:pointer-events-auto"
                      onclick={(event: MouseEvent) => event.preventDefault()}
                    >
                      <RefreshCw class="h-4 w-4" />
                    </IconButton>
                  {/if}
                </div>
              </div>
            </div>
          </Card>
        {/if}

        <!-- Top cards selected via tabs instead of stacked, like the
        Summary/Agent tabs on the search page. Trello GEZJ9CTq. -->
        <Tabs bind:value={activeTopTab} class="mb-6">
          <TabsList>
            <TabsTrigger value="details">Details</TabsTrigger>
            <TabsTrigger value="sync">Sync Settings</TabsTrigger>
            <TabsTrigger value="search">Search &amp; Embeddings</TabsTrigger>
          </TabsList>

          <TabsContent value="details">
            <Card class="p-6">
              <!-- Last Sync / Next Sync / Status intentionally omitted here -
              they live on the "Sync Settings" tab (last/next check) and the
              status dropdown in the header (0MHFxGls). -->
              <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div class="space-y-1">
                  <p class="text-muted-foreground text-sm">Total Items</p>
                  <p class="font-medium">{totalItems.toLocaleString()}</p>
                </div>
                <div class="space-y-1">
                  <p class="text-muted-foreground text-sm">
                    Integration Domain
                  </p>
                  <p class="font-mono text-sm font-medium">
                    {userIntegration.integrationDomain}
                  </p>
                </div>
                <div class="space-y-1">
                  <p class="text-muted-foreground text-sm">Created</p>
                  <p class="font-medium">
                    {new Date(userIntegration.createdAt).toLocaleDateString(
                      'en-US',
                      { year: 'numeric', month: 'short', day: 'numeric' },
                    )}
                  </p>
                </div>
              </div>
            </Card>
            <IntegrationTeams
              userIntegrationId={userIntegration.id}
              {isOwner}
            />
          </TabsContent>

          <TabsContent value="sync">
            <Card class="p-6">
              <div class="space-y-4">
                <div>
                  <label
                    for="poll-interval"
                    class="mb-2 block text-sm font-medium"
                  >
                    Check for new content every:
                  </label>

                  <div class="flex flex-wrap items-center gap-3">
                    <input
                      id="poll-interval"
                      type="number"
                      bind:value={pollIntervalMinutes}
                      min="5"
                      max="1440"
                      class="border-input bg-background ring-offset-background focus-visible:ring-ring w-24 rounded-md border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none"
                    />
                    <span class="text-muted-foreground text-sm">minutes</span>

                    <Button
                      onclick={updatePollInterval}
                      disabled={isSavingPollInterval ||
                        pollIntervalMinutes ===
                          userIntegration.pollIntervalMinutes}
                      size="sm"
                    >
                      {isSavingPollInterval ? 'Saving...' : 'Update'}
                    </Button>
                  </div>

                  <!-- Preset buttons -->
                  <div class="mt-3 flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onclick={() => (pollIntervalMinutes = 5)}
                    >
                      Realtime (5 min)
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onclick={() => (pollIntervalMinutes = 15)}
                    >
                      Frequent (15 min)
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onclick={() => (pollIntervalMinutes = 60)}
                    >
                      Hourly
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onclick={() => (pollIntervalMinutes = 1440)}
                    >
                      Daily
                    </Button>
                  </div>
                </div>

                <Separator />

                <!-- Sync status display -->
                <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <p class="text-muted-foreground text-sm">Next check:</p>
                    <p class="font-medium">
                      {formatNextSync(userIntegration)}
                      {#if userIntegration.syncStatus === 'active' && userIntegration.nextSyncAt}
                        <span class="text-muted-foreground text-sm">
                          ({new Date(
                            userIntegration.nextSyncAt,
                          ).toLocaleTimeString()})
                        </span>
                      {/if}
                    </p>
                  </div>
                  {#if userIntegration.lastSyncAt}
                    <div>
                      <p class="text-muted-foreground text-sm">Last check:</p>
                      <p class="font-medium">
                        {formatTimestamp(userIntegration.lastSyncAt)}
                      </p>
                    </div>
                  {/if}
                </div>
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="search">
            <Card class="p-6">
              {#if isLoadingAttachedConfig}
                <Skeleton class="h-12 w-full" />
              {:else if attachments.length > 0}
                <ul class="space-y-3">
                  {#each attachments as item (item.attachment.id)}
                    <li
                      class="flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <p class="text-muted-foreground text-sm">
                          Embedding config attached
                        </p>
                        <p class="font-medium">
                          {attachedConfigName(item)}
                        </p>
                      </div>
                      <IconButton
                        label={`Detach ${attachedConfigName(item)}`}
                        variant="destructive"
                        onclick={() => (attachmentToDetach = item)}
                      >
                        <Unlink class="h-4 w-4" />
                      </IconButton>
                    </li>
                  {/each}
                </ul>
                <div
                  class="mt-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <IconButton
                    label="Attach Another"
                    onclick={handleOpenAttachDialog}
                  >
                    <Link2 class="h-4 w-4" />
                  </IconButton>
                  <Tooltip.Provider>
                    <Tooltip.Root>
                      <Tooltip.Trigger>
                        {#snippet child({ props })}
                          <Button
                            {...props}
                            onclick={handleReindex}
                            disabled={isReindexing}
                            variant="outline"
                            class="gap-2"
                          >
                            <RefreshCw
                              class="h-4 w-4 {isReindexing
                                ? 'animate-spin'
                                : ''}"
                            />
                            {isReindexing ? 'Reindexing...' : 'Reindex'}
                          </Button>
                        {/snippet}
                      </Tooltip.Trigger>
                      <Tooltip.Content class="max-w-xs">
                        Regenerates the search embeddings for this integration's
                        content that's already stored in Yew Search. It does not
                        re-fetch from the source - it re-embeds the existing
                        data into the search index (e.g. after you attach or
                        change an embedding config).
                      </Tooltip.Content>
                    </Tooltip.Root>
                  </Tooltip.Provider>
                </div>
              {:else}
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <p class="text-muted-foreground text-sm">
                    No embedding config attached - this integration's content
                    won't show up in semantic/vector search until one is.
                    Embedding configs with Always Apply turned on are attached
                    to new integrations automatically.
                  </p>
                  <IconButton
                    label="Attach Embedding Config"
                    class="shrink-0"
                    onclick={handleOpenAttachDialog}
                  >
                    <Link2 class="h-4 w-4" />
                  </IconButton>
                </div>
              {/if}
            </Card>
          </TabsContent>
        </Tabs>

        <Separator class="my-8" />

        <!-- Content Section -->
        <div>
          <h2 class="mb-4 text-xl font-semibold">
            Recent Content
            <span class="text-muted-foreground text-base font-normal"
              >({totalItems.toLocaleString()} items)</span
            >
          </h2>

          {#if isLoadingContent}
            <!-- Loading Skeletons -->
            <div class="space-y-4">
              {#each Array(5) as _}
                <Skeleton class="h-32 w-full" />
              {/each}
            </div>
          {:else if contentItems.length === 0}
            <!-- Empty State -->
            <Card class="p-12 text-center">
              <div class="mb-4 text-6xl">📭</div>
              <h3 class="mb-2 text-lg font-semibold">No content synced yet</h3>
              <p class="text-muted-foreground mb-4">
                This integration is connected but hasn't synced any content yet.
                Content will appear here after the next sync.
              </p>
              {#if userIntegration.syncStatus === 'active' && userIntegration.nextSyncAt}
                <p class="text-muted-foreground text-sm">
                  Next sync: {formatRelativeTime(userIntegration.nextSyncAt)}
                </p>
              {/if}
            </Card>
          {:else}
            <!-- Content Items -->
            <div class="space-y-4">
              {#each contentItems as item (item.id)}
                {@const displayItem = formatContentItem(item)}
                <!-- break-words so long unbroken strings (the source URL
                     especially - no natural wrap points) don't overflow
                     the card instead of wrapping. subtitle is the
                     content's original-source URL (content.source) -
                     linking it out was missing entirely before, so
                     "email links (and other content types)" never
                     pointed anywhere. See Trello cards NCbtrQjV,
                     015JKjgy. -->
                <Card class="p-6 transition-shadow hover:shadow-md">
                  <h3 class="mb-1 text-lg font-semibold break-words">
                    {displayItem.title}
                  </h3>
                  {#if isInternalDisplay}
                    <!-- Internal-display content has no browsable source, so
                         open it in a sheet instead of a dead external link
                         (sZYLN4YC, mirrors the search interface). -->
                    <button
                      type="button"
                      onclick={() => openContentSheet(item)}
                      class="text-muted-foreground mb-2 flex items-center gap-1 text-sm hover:underline"
                    >
                      <FileText class="h-3 w-3 flex-shrink-0" />
                      <span>View Content</span>
                    </button>
                  {:else if displayItem.subtitle}
                    <!-- min-w-0 on the text span, not just break-words -
                         flex items default to min-width: auto, which
                         refuses to shrink below the text's unwrapped
                         intrinsic width no matter what overflow-wrap
                         says, so break-words alone never got a chance
                         to engage and the URL visually spilled past the
                         card. Confirmed live with a synthetic long URL
                         before this fix, and again after. Same gotcha
                         as Trello card Coise03i (App.svelte). -->
                    <a
                      href={displayItem.subtitle}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="text-muted-foreground mb-2 flex items-center gap-1 text-sm hover:underline"
                    >
                      <ExternalLink class="h-3 w-3 flex-shrink-0" />
                      <span class="min-w-0 break-words"
                        >{displayItem.subtitle}</span
                      >
                    </a>
                  {/if}
                  <p class="mb-3 text-sm leading-relaxed break-words">
                    {displayItem.body}
                  </p>
                  <div
                    class="text-muted-foreground flex items-center gap-2 text-xs"
                  >
                    <span>{displayItem.icon}</span>
                    <span>{displayItem.source}</span>
                    <span>•</span>
                    <span>{displayItem.timestamp}</span>
                  </div>
                </Card>
              {/each}
            </div>

            <!-- Pagination -->
            {#if totalPages > 1}
              <nav
                class="mx-auto mt-8 flex w-full justify-center"
                aria-label="pagination"
              >
                <PaginationContent>
                  <Button
                    variant="ghost"
                    size="default"
                    class="gap-1 px-2.5"
                    onclick={() => handlePageChange(currentPage - 1)}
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
                        onclick={() => handlePageChange(i + 1)}
                        aria-current={currentPage === i + 1
                          ? 'page'
                          : undefined}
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
                    onclick={() => handlePageChange(currentPage + 1)}
                    disabled={currentPage === totalPages}
                    aria-label="Go to next page"
                  >
                    <span class="hidden sm:block">Next</span>
                  </Button>
                </PaginationContent>
              </nav>
            {/if}
          {/if}
        </div>
      {/if}
    {/if}
  </div>
</div>

<!-- Attach Embedding Config: picker -->
<Dialog.Root bind:open={isAttachDialogOpen}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>Attach Embedding Config</Dialog.Title>
      <Dialog.Description>
        Choose the embedding configs to attach to this integration.
      </Dialog.Description>
    </Dialog.Header>

    {#if isLoadingAvailableConfigs}
      <div class="space-y-2">
        {#each Array(3) as _}
          <Skeleton class="h-14 w-full" />
        {/each}
      </div>
    {:else if allAvailableConfigs.length === 0}
      <p class="text-muted-foreground py-6 text-center text-sm">
        No embedding configs exist yet. Create one on the Embedding Configs page
        first.
      </p>
    {:else}
      <div class="space-y-2">
        {#each availableConfigs as c (c.id)}
          <label
            class="hover:bg-muted flex w-full cursor-pointer items-center gap-3 rounded-md border p-3 text-left transition-colors"
          >
            <Checkbox
              checked={isConfigSelected(c.id)}
              onCheckedChange={() => toggleConfigSelected(c)}
              aria-label={`Select ${configDisplayName(c)}`}
            />
            <div>
              <p class="font-medium">{configDisplayName(c)}</p>
              <p class="text-muted-foreground text-sm">
                {c.provider} · {c.model || 'unknown model'}
              </p>
            </div>
          </label>
        {/each}
      </div>

      {#if configPickerTotalPages > 1}
        <Pagination.Root
          count={allAvailableConfigs.length}
          page={configPickerPage}
          perPage={CONFIGS_PER_PAGE}
          onPageChange={(page) => (configPickerPage = page)}
        >
          {#snippet children({ pages, currentPage })}
            <Pagination.Content>
              <Pagination.Item>
                <Pagination.Previous />
              </Pagination.Item>
              {#each pages as page (page.key)}
                {#if page.type === 'ellipsis'}
                  <Pagination.Item>
                    <Pagination.Ellipsis />
                  </Pagination.Item>
                {:else}
                  <Pagination.Item>
                    <Pagination.Link
                      {page}
                      isActive={currentPage === page.value}
                    >
                      {page.value}
                    </Pagination.Link>
                  </Pagination.Item>
                {/if}
              {/each}
              <Pagination.Item>
                <Pagination.Next />
              </Pagination.Item>
            </Pagination.Content>
          {/snippet}
        </Pagination.Root>
      {/if}
    {/if}

    <Dialog.Footer>
      <Button
        variant="outline"
        onclick={() => {
          isAttachDialogOpen = false;
          selectedConfigsToAttach = [];
        }}
      >
        Cancel
      </Button>
      <Button
        onclick={handleSubmitAttachPicker}
        disabled={selectedConfigsToAttach.length === 0}
      >
        Continue{selectedConfigsToAttach.length > 0
          ? ` (${selectedConfigsToAttach.length})`
          : ''}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<!-- Attach Embedding Config: reindex warning -->
<AlertDialog.Root
  open={!isAttachDialogOpen && selectedConfigsToAttach.length > 0}
>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>
        Attach {selectedConfigsToAttach.length} embedding config{selectedConfigsToAttach.length ===
        1
          ? ''
          : 's'}?
      </AlertDialog.Title>
      <AlertDialog.Description>
        {ATTACH_REINDEX_WARNING}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <ul
      class="text-muted-foreground max-h-40 space-y-1 overflow-y-auto text-sm"
    >
      {#each selectedConfigsToAttach as c (c.id)}
        <li>{configDisplayName(c)}</li>
      {/each}
    </ul>
    <AlertDialog.Footer>
      <AlertDialog.Cancel onclick={handleCancelAttachConfirm}>
        Cancel
      </AlertDialog.Cancel>
      <AlertDialog.Action onclick={handleConfirmAttach} disabled={isAttaching}>
        {isAttaching ? 'Attaching...' : 'Attach'}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>

<!-- Detach embedding config confirmation -->
<AlertDialog.Root open={attachmentToDetach !== null}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Detach embedding config?</AlertDialog.Title>
      <AlertDialog.Description>
        New and updated content from this integration will no longer be embedded
        with "{attachmentToDetach
          ? attachedConfigName(attachmentToDetach)
          : ''}". Embeddings already created are kept. Attaching it again will
        reindex this integration.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel onclick={() => (attachmentToDetach = null)}>
        Cancel
      </AlertDialog.Cancel>
      <AlertDialog.Action onclick={handleConfirmDetach} disabled={isDetaching}>
        {isDetaching ? 'Detaching...' : 'Detach'}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>

<!-- Force re-sync confirmation -->
<AlertDialog.Root bind:open={isResyncDialogOpen}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Resync all data from source?</AlertDialog.Title>
      <AlertDialog.Description>
        Warning: This will resync all data from the source, re-fetching every
        item even if Yew Search already has it. This can take a significant
        amount of time and runs in the background.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action onclick={handleResync}>Resync</AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>

<!-- Reconfigure settings: reuses the manifest-driven setup form (5ts2akbI).
     Blank fields are left out of the PATCH, so the backend keeps their current
     value (merge + ignore-empty) and secrets never round-trip to the browser. -->
<Dialog.Root bind:open={isEditSettingsOpen}>
  <Dialog.Content class="sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>Edit Settings</Dialog.Title>
      <Dialog.Description>
        Update this integration's settings. Saved secrets aren't shown — leave
        them blank to keep their current value. Only fields you change are
        saved.
      </Dialog.Description>
    </Dialog.Header>
    {#if isLoadingManifest}
      <div class="space-y-3 py-2">
        <Skeleton class="h-10 w-full" />
        <Skeleton class="h-10 w-full" />
        <Skeleton class="h-10 w-full" />
      </div>
    {:else if manifest?.controlFlow && manifest.controlFlow.length > 0}
      {#key editFormKey}
        <DynamicIntegrationForm
          controlFlow={manifest.controlFlow}
          initialValues={editInitialValues}
          redactedFields={userIntegration?.redacted ?? []}
          onSubmit={handleEditSettingsSubmit}
          onCancel={() => (isEditSettingsOpen = false)}
          submitLabel="Update Settings"
          submittingLabel="Updating..."
          requireFields={false}
        />
      {/key}
    {:else}
      <p class="text-muted-foreground py-4 text-sm">
        This integration has no editable settings.
      </p>
    {/if}
  </Dialog.Content>
</Dialog.Root>

<!-- Content sheet for internal-display items (sZYLN4YC): shows the content
     body in place of navigating to a non-browsable source. -->
<Sheet bind:open={contentSheetOpen}>
  <SheetContent class="w-full gap-0 sm:w-1/2 sm:max-w-none">
    <SheetHeader>
      <SheetTitle>
        {contentSheetItem?.content?.title ||
          contentSheetItem?.externalId ||
          'Content'}
      </SheetTitle>
    </SheetHeader>
    {#if contentSheetItem}
      <div class="overflow-y-auto p-4">
        <p class="text-sm leading-relaxed break-words whitespace-pre-wrap">
          {contentSheetItem.content?.body ||
            contentSheetItem.content?.summary ||
            contentSheetItem.searchableText ||
            'No content available'}
        </p>
      </div>
    {/if}
    <SheetFooter>
      <SheetClose>
        {#snippet child({ props })}
          <Button {...props} variant="outline">Close</Button>
        {/snippet}
      </SheetClose>
    </SheetFooter>
  </SheetContent>
</Sheet>
