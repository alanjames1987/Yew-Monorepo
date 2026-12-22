<script lang="ts">
  // Shared list/create/edit/delete page for chat-model configs - used by
  // routes/rag-config.svelte and routes/agent-config.svelte, whose
  // backends (/v1/rag-config, /v1/agent-config) have the same shape.
  // agent_config adds maxSteps, shown when `showMaxSteps` is set.

  import { onMount, type Snippet } from 'svelte';
  import { toast } from 'svelte-sonner';
  import { Pencil, Plus, Trash2, Star } from 'lucide-svelte';

  import { Button } from '$lib/components/ui/button';
  import IconButton from '$lib/components/IconButton.svelte';
  import { Input } from '$lib/components/ui/input';
  import { PasswordInput } from '$lib/components/ui/password-input';
  import { Label } from '$lib/components/ui/label';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import { Textarea } from '$lib/components/ui/textarea';
  import { Toaster } from '$lib/components/ui/sonner';
  import * as Card from '$lib/components/ui/card';
  import * as Dialog from '$lib/components/ui/dialog';
  import * as AlertDialog from '$lib/components/ui/alert-dialog';
  import * as Tooltip from '$lib/components/ui/tooltip';
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
  } from '$lib/components/ui/select';
  import { config } from '$lib/config';
  import { authenticatedFetch } from '$lib/api';
  import { UserOrganizations } from '$lib/organizations.svelte';
  import OrganizationSelect from '$lib/components/OrganizationSelect.svelte';

  // Props

  interface Props {
    // Backend resource path, e.g. 'rag-config'
    resource: string;
    // Page heading, plural (e.g. 'RAG Configs'), and the singular used in
    // dialog titles and toasts (e.g. 'RAG Config')
    title: string;
    itemTitle: string;
    description: string;
    // Lower-case name used in messages, e.g. 'RAG config'
    noun: string;
    promptPlaceholder: string;
    showMaxSteps?: boolean;
    // Shown under the header, e.g. the agent page's "agent not installed"
    // warning.
    notice?: Snippet;
  }

  let {
    resource,
    title,
    itemTitle,
    description,
    noun,
    promptPlaceholder,
    showMaxSteps = false,
    notice,
  }: Props = $props();

  // Types

  interface ChatModelConfigResult {
    id: string;
    organizationId: string;
    createdByUserId: string;
    provider: string;
    name: string | null;
    model: string;
    baseUrl: string | null;
    prompt: string | null;
    maxSteps?: number;
    createdAt: string;
    updatedAt: string;
  }

  // Provider routing keys build-chat-model.ts supports - see
  // backend/src/common/llm/build-chat-model.ts.
  const PROVIDERS = [
    'openai',
    'anthropic',
    'ollama',
    'google-genai',
    'mistralai',
  ];

  const DEFAULT_MAX_STEPS = '10';

  // State

  let configs = $state<ChatModelConfigResult[]>([]);
  let isLoading = $state(false);
  const organizations = new UserOrganizations();

  // The user's default config of this type (from /v1/user-setting). The field
  // name is derived from `resource`, e.g. 'rag-config' -> 'defaultRagConfigId'.
  const settingField = $derived(
    `default${resource
      .replace(/-config$/, '')
      .replace(/^(\w)/, (m) => m.toUpperCase())}ConfigId`,
  );
  let defaultConfigId = $state<string | null>(null);

  // Form dialog state - shared by create and edit. editingId is null
  // when creating.
  let isFormOpen = $state(false);
  let isSaving = $state(false);
  let editingId = $state<string | null>(null);
  let formName = $state('');
  let formProvider = $state('anthropic');
  let formModel = $state('');
  let formBaseUrl = $state('');
  let formApiKey = $state('');
  let formPrompt = $state('');
  let formMaxSteps = $state(DEFAULT_MAX_STEPS);
  // Create only: an existing config stays in its organization
  let formOrganizationId = $state('');

  // Delete confirmation state
  let configToDelete = $state<ChatModelConfigResult | null>(null);
  let isDeleting = $state(false);

  // Helpers

  function displayName(c: ChatModelConfigResult): string {
    return c.name || c.model || c.provider;
  }

  function openCreate() {
    editingId = null;
    formName = '';
    formProvider = 'anthropic';
    formModel = '';
    formBaseUrl = '';
    formApiKey = '';
    formPrompt = '';
    formMaxSteps = DEFAULT_MAX_STEPS;
    formOrganizationId = organizations.defaultId;
    isFormOpen = true;
  }

  function openEdit(c: ChatModelConfigResult) {
    editingId = c.id;
    formName = c.name || '';
    formProvider = c.provider;
    formModel = c.model || '';
    formBaseUrl = c.baseUrl || '';
    // The stored key is never sent to the browser - blank keeps it
    formApiKey = '';
    formPrompt = c.prompt || '';
    formMaxSteps = String(c.maxSteps ?? DEFAULT_MAX_STEPS);
    isFormOpen = true;
  }

  // Data

  async function fetchConfigs() {
    isLoading = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/${resource}?limit=100`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );

      if (!response.ok) {
        throw new Error(`Failed to fetch ${noun}s`);
      }

      const data = await response.json();
      configs = data.results;
    } catch (error) {
      console.error(`Failed to fetch ${noun}s:`, error);
      toast.error('Error', {
        description: `Failed to load ${noun}s. Please try again.`,
      });
    } finally {
      isLoading = false;
    }
  }

  // Default (user-setting) handlers

  async function fetchUserSetting() {
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-setting`,
        { method: 'GET', headers: { 'Content-Type': 'application/json' } },
      );
      if (!response.ok) return;
      const data = await response.json();
      defaultConfigId = data.result?.[settingField] ?? null;
    } catch (error) {
      console.error('Failed to load user setting:', error);
    }
  }

  async function setAsDefault(c: ChatModelConfigResult) {
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/user-setting`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ [settingField]: c.id }),
        },
      );
      if (!response.ok) {
        throw new Error('Failed to set default');
      }
      defaultConfigId = c.id;
      toast.success('Search default updated', {
        description: `"${displayName(c)}" is now your search default ${noun}.`,
      });
    } catch (error) {
      console.error(`Failed to set default ${noun}:`, error);
      toast.error('Error', {
        description: 'Failed to set the default. Please try again.',
      });
    }
  }

  // Form handlers

  async function handleFormSubmit() {
    if (!formModel.trim()) {
      toast.error('Error', { description: 'Model is required.' });
      return;
    }

    let maxSteps: number | undefined;
    if (showMaxSteps) {
      maxSteps = parseInt(formMaxSteps, 10);
      if (isNaN(maxSteps) || maxSteps < 1 || maxSteps > 100) {
        toast.error('Error', {
          description: 'Max steps must be a whole number from 1 to 100.',
        });
        return;
      }
    }

    const body: {
      provider: string;
      model: string;
      baseUrl?: string;
      apiKey?: string;
      // null clears it on update
      name?: string | null;
      prompt?: string | null;
      maxSteps?: number;
      organizationId?: string;
    } = {
      provider: formProvider,
      model: formModel.trim(),
    };
    if (formBaseUrl.trim()) {
      body.baseUrl = formBaseUrl.trim();
    }
    if (formApiKey.trim()) {
      body.apiKey = formApiKey.trim();
    }
    if (maxSteps !== undefined) {
      body.maxSteps = maxSteps;
    }

    const isEdit = editingId !== null;
    if (!isEdit) {
      const organizationId = organizations.forCreate(formOrganizationId);
      if (!organizationId) {
        toast.error('Error', {
          description: organizations.cannotCreateReason,
        });
        return;
      }
      body.organizationId = organizationId;
    }
    if (isEdit) {
      // null clears name/prompt on update
      body.name = formName.trim() || null;
      body.prompt = formPrompt.trim() || null;
    } else {
      body.name = formName.trim() || undefined;
      body.prompt = formPrompt.trim() || undefined;
    }

    isSaving = true;
    try {
      const response = await authenticatedFetch(
        isEdit
          ? `${config.BACKEND_URL}/v1/${resource}/${editingId}`
          : `${config.BACKEND_URL}/v1/${resource}`,
        {
          method: isEdit ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
      );

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        const message = Array.isArray(data?.message)
          ? data.message.join(', ')
          : data?.message;
        throw new Error(message || `Failed to save ${noun}`);
      }

      toast.success('Success', {
        description: isEdit ? `${itemTitle} saved.` : `${itemTitle} created.`,
      });

      isFormOpen = false;
      await fetchConfigs();
    } catch (error) {
      console.error(`Failed to save ${noun}:`, error);
      toast.error('Error', {
        description:
          error instanceof Error
            ? error.message
            : `Failed to save ${noun}. Please try again.`,
      });
    } finally {
      isSaving = false;
    }
  }

  // Delete handlers

  async function handleConfirmDelete() {
    if (!configToDelete) return;

    isDeleting = true;
    try {
      const response = await authenticatedFetch(
        `${config.BACKEND_URL}/v1/${resource}/${configToDelete.id}`,
        { method: 'DELETE' },
      );

      if (!response.ok) {
        throw new Error(`Failed to delete ${noun}`);
      }

      configs = configs.filter((c) => c.id !== configToDelete?.id);
      configToDelete = null;
    } catch (error) {
      console.error(`Failed to delete ${noun}:`, error);
      toast.error('Error', {
        description: `Failed to delete the ${noun}. Please try again.`,
      });
    } finally {
      isDeleting = false;
    }
  }

  // lifecycle

  onMount(() => {
    fetchConfigs();
    fetchUserSetting();
    organizations.load();
  });
</script>

<Toaster />

<div class="bg-background min-h-screen">
  <div class="text-foreground mx-auto max-w-4xl p-6">
    <!-- Header -->
    <header class="mb-8 flex items-start justify-between gap-4">
      <div>
        <h1 class="text-3xl font-bold tracking-tight md:text-4xl">
          {title}
        </h1>
        <p class="text-muted-foreground mt-2">
          {description} Shared with everyone in your organization.
        </p>
      </div>
      <IconButton label="New Config" class="shrink-0" onclick={openCreate}>
        <Plus class="h-4 w-4" />
      </IconButton>
    </header>

    {@render notice?.()}

    <!-- Loading -->
    {#if isLoading}
      <div class="space-y-4">
        {#each Array(3) as _}
          <Skeleton class="h-24 w-full rounded-lg" />
        {/each}
      </div>

      <!-- Empty -->
    {:else if configs.length === 0}
      <div class="py-12 text-center">
        <p class="text-muted-foreground text-lg">No {noun}s yet</p>
        <p class="text-muted-foreground mt-2 text-sm">
          Create one to choose which model is used.
        </p>
      </div>

      <!-- List -->
    {:else}
      <div class="space-y-4">
        {#each configs as c (c.id)}
          <Card.Root>
            <Card.Header>
              <div class="flex items-center justify-between gap-2">
                <Card.Title class="flex items-center gap-2 text-lg">
                  {displayName(c)}
                  {#if c.id === defaultConfigId}
                    <Tooltip.Provider>
                      <Tooltip.Root>
                        <Tooltip.Trigger>
                          {#snippet child({ props })}
                            <span
                              {...props}
                              class="inline-flex"
                              aria-label={`Default ${noun}`}
                            >
                              <Star
                                class="h-4 w-4 fill-yellow-400 text-yellow-500"
                              />
                            </span>
                          {/snippet}
                        </Tooltip.Trigger>
                        <Tooltip.Content class="max-w-xs">
                          This is your search default {noun}. Searches use it
                          unless you pick a different one in advanced settings.
                        </Tooltip.Content>
                      </Tooltip.Root>
                    </Tooltip.Provider>
                  {/if}
                </Card.Title>
                <div class="flex items-center gap-1">
                  <IconButton label="Edit" onclick={() => openEdit(c)}>
                    <Pencil class="h-4 w-4" />
                  </IconButton>
                  <IconButton
                    label="Delete"
                    variant="destructive"
                    onclick={() => (configToDelete = c)}
                  >
                    <Trash2 class="h-4 w-4" />
                  </IconButton>
                </div>
              </div>
              <Card.Description>
                {c.provider} · {c.model || 'unknown model'}
              </Card.Description>
            </Card.Header>
            <Card.Content class="space-y-3">
              <div
                class="text-muted-foreground grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3"
              >
                <div class="truncate">
                  <span class="text-foreground font-medium">Base URL:</span>
                  {c.baseUrl || 'Provider default'}
                </div>
                {#if showMaxSteps}
                  <div>
                    <span class="text-foreground font-medium">Max steps:</span>
                    {c.maxSteps ?? '-'}
                  </div>
                {/if}
                <div>
                  <span class="text-foreground font-medium">Created:</span>
                  {new Date(c.createdAt).toLocaleDateString()}
                </div>
                {#if organizations.nameOf(c.organizationId)}
                  <div class="truncate" data-testid="config-organization-name">
                    <span class="text-foreground font-medium"
                      >Organization:</span
                    >
                    {organizations.nameOf(c.organizationId)}
                  </div>
                {/if}
              </div>
              {#if c.prompt}
                <p class="text-muted-foreground line-clamp-2 text-sm">
                  <span class="text-foreground font-medium">Prompt:</span>
                  {c.prompt}
                </p>
              {/if}
              {#if c.id !== defaultConfigId}
                <Button
                  variant="outline"
                  size="sm"
                  class="gap-2"
                  onclick={() => setAsDefault(c)}
                >
                  <Star class="h-4 w-4" />
                  Set as Search Default
                </Button>
              {/if}
            </Card.Content>
          </Card.Root>
        {/each}
      </div>
    {/if}
  </div>
</div>

<!-- Create / Edit Dialog -->
<Dialog.Root bind:open={isFormOpen}>
  <Dialog.Content
    class="max-h-[90vh] overflow-y-auto sm:max-w-lg"
    loading={isSaving}
  >
    <Dialog.Header>
      <Dialog.Title>
        {editingId ? `Edit ${itemTitle}` : `New ${itemTitle}`}
      </Dialog.Title>
      <Dialog.Description>
        Saving sends the provider one short test request, so a wrong API key,
        model or base URL is caught here. Hosted providers charge a few tokens
        for it.
      </Dialog.Description>
    </Dialog.Header>

    <div class="space-y-4">
      {#if !editingId}
        <OrganizationSelect
          organizations={organizations.list}
          bind:value={formOrganizationId}
        />
      {/if}

      <div class="space-y-1.5">
        <Label for="cm-name">Name (optional)</Label>
        <Input
          id="cm-name"
          bind:value={formName}
          placeholder="e.g. Sonnet (production)"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="cm-provider">Provider</Label>
        <Select
          type="single"
          value={formProvider}
          onValueChange={(v) => (formProvider = v)}
        >
          <SelectTrigger id="cm-provider" class="w-full">
            {formProvider}
          </SelectTrigger>
          <SelectContent>
            {#each PROVIDERS as p}
              <SelectItem value={p} label={p} />
            {/each}
          </SelectContent>
        </Select>
      </div>

      <div class="space-y-1.5">
        <Label for="cm-model">Model</Label>
        <Input
          id="cm-model"
          bind:value={formModel}
          placeholder="e.g. claude-sonnet-5-5"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="cm-base-url">Base URL (optional)</Label>
        <Input
          id="cm-base-url"
          bind:value={formBaseUrl}
          placeholder="Leave blank for the provider's default API"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="cm-api-key">API Key</Label>
        <PasswordInput
          id="cm-api-key"
          bind:value={formApiKey}
          placeholder={editingId
            ? 'Leave blank to keep the saved key'
            : 'Not needed for self-hosted providers'}
        />
      </div>

      <div class="space-y-1.5">
        <Label for="cm-prompt">Prompt (optional)</Label>
        <Textarea
          id="cm-prompt"
          bind:value={formPrompt}
          rows={4}
          placeholder={promptPlaceholder}
        />
      </div>

      {#if showMaxSteps}
        <div class="space-y-1.5">
          <Label for="cm-max-steps">Max Steps Per Run</Label>
          <Input
            id="cm-max-steps"
            type="number"
            min="1"
            max="100"
            bind:value={formMaxSteps}
          />
        </div>
      {/if}
    </div>

    <Dialog.Footer>
      <Button variant="outline" onclick={() => (isFormOpen = false)}>
        Cancel
      </Button>
      <Button
        onclick={handleFormSubmit}
        disabled={isSaving || (!editingId && organizations.hasFailed)}
      >
        {#if isSaving}
          Checking and saving...
        {:else}
          {editingId ? 'Save' : 'Create'}
        {/if}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<!-- Delete Confirmation -->
<AlertDialog.Root open={configToDelete !== null}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Delete {noun}?</AlertDialog.Title>
      <AlertDialog.Description>
        Are you sure you want to delete "{configToDelete
          ? displayName(configToDelete)
          : ''}"? Its saved API key is deleted with it. This can't be undone.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel onclick={() => (configToDelete = null)}
        >Cancel</AlertDialog.Cancel
      >
      <AlertDialog.Action onclick={handleConfirmDelete} disabled={isDeleting}>
        {isDeleting ? 'Deleting...' : 'Delete'}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
