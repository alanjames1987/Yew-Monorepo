<script lang="ts">
  import { onMount } from 'svelte';

  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import { Skeleton } from '$lib/components/ui/skeleton';
  import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
  } from '$lib/components/ui/dialog';

  import Sidebar from '$lib/components/Sidebar.svelte';
  import SidebarToggle from '$lib/components/SidebarToggle.svelte';

  // Types
  interface Integration {
    domain: string;
    name: string;
    icon: string;
    description: string;
    version: string;
  }

  // Sidebar state
  let sidebarOpen = $state(false);

  // Component state
  let integrations = $state<Integration[]>([]);
  let isLoading = $state(false);
  let isModalOpen = $state(false);
  let selectedIntegration = $state<Integration | null>(null);
  let configValue = $state('');
  let isSubmitting = $state(false);

  // TODO: Remove fake data once API is connected
  const FAKE_INTEGRATIONS: Integration[] = [
    {
      domain: 'gmail',
      name: 'Gmail',
      icon: '/api/v1/integration/gmail/icon.png',
      description: 'Connect your Gmail account to search through emails',
      version: '1.0.0',
    },
    {
      domain: 'slack',
      name: 'Slack',
      icon: '/api/v1/integration/slack/icon.png',
      description: 'Search messages and files from Slack workspaces',
      version: '1.2.0',
    },
    {
      domain: 'google-drive',
      name: 'Google Drive',
      icon: '/api/v1/integration/google-drive/icon.png',
      description: 'Index and search files from Google Drive',
      version: '2.0.1',
    },
  ];

  // handlers

  /**
   * handleModalCancel - Closes modal and clears state
   */
  function handleModalCancel() {
    configValue = '';
    isModalOpen = false;
    selectedIntegration = null;
  }

  /**
   * handleAddClick - Opens modal to configure integration
   */
  function handleAddClick(integration: Integration) {
    configValue = '';
    selectedIntegration = integration;
    isModalOpen = true;
  }

  /**
   * handleModalSubmit - Submits integration configuration
   */
  async function handleModalSubmit() {
    if (!configValue.trim() || !selectedIntegration) {
      return;
    }

    isSubmitting = true;

    try {
      // Simulate API delay
      await new Promise((resolve) => setTimeout(resolve, 1000));

      // TODO: Replace with actual API call
      // const response = await fetch('/api/v1/user-integration', {
      //   method: 'POST',
      //   headers: { 'Content-Type': 'application/json' },
      //   body: JSON.stringify({
      //     domain: selectedIntegration.domain,
      //     config: configValue
      //   })
      // });
      //
      // if (!response.ok) throw new Error('Failed to add integration');

      console.log(
        'Added integration:',
        selectedIntegration.domain,
        configValue,
      );

      // Close modal on success
      handleModalCancel();

      // TODO: Navigate to user-integration page or show success message
      // window.location.hash = '#/user-integration';
    } catch (error) {
      console.error('Failed to add integration:', error);
      // TODO: Show error toast
    } finally {
      isSubmitting = false;
    }
  }

  // lifecycle

  onMount(() => {
    isLoading = true;

    // TODO: Replace with actual API call
    // const response = await fetch('/api/v1/integration');
    // const data = await response.json();
    // integrations = data.integrations;

    // Temporary: Use fake data
    integrations = FAKE_INTEGRATIONS;
    isLoading = false;
  });
</script>

<SidebarToggle onClick={() => (sidebarOpen = true)} />
<Sidebar isOpen={sidebarOpen} onClose={() => (sidebarOpen = false)} />

<div class="bg-background text-foreground mx-auto min-h-screen max-w-4xl p-6">
  <!-- Header -->
  <header class="mb-8">
    <h1 class="text-3xl font-bold tracking-tight md:text-4xl">Integrations</h1>
    <p class="text-muted-foreground mt-2">
      Connect data sources to search through your content
    </p>
  </header>

  <!-- Loading State -->
  {#if isLoading}
    <div class="space-y-4">
      {#each Array(3) as _}
        <div
          class="border-border flex items-center justify-between border-b py-4"
        >
          <div class="flex items-center gap-4">
            <Skeleton class="h-12 w-12 rounded" />
            <div class="space-y-2">
              <Skeleton class="h-5 w-32" />
              <Skeleton class="h-4 w-64" />
              <Skeleton class="h-3 w-16" />
            </div>
          </div>
          <Skeleton class="h-9 w-32" />
        </div>
      {/each}
    </div>

    <!-- Empty State -->
  {:else if integrations.length === 0}
    <div class="py-12 text-center">
      <p class="text-muted-foreground text-lg">No integrations available</p>
    </div>

    <!-- Integration List -->
  {:else}
    <ul class="space-y-0">
      {#each integrations as integration (integration.domain)}
        <li
          class="hover:bg-accent/50 border-border flex items-center justify-between border-b px-6 py-4 transition-colors"
        >
          <!-- Left: Integration info -->
          <div class="flex items-center gap-4">
            <!-- Icon -->
            <img
              src={integration.icon}
              alt={`${integration.name} icon`}
              onerror={(e) => {
                (e.currentTarget as HTMLImageElement).src = '/images/icon.png';
              }}
              class="h-12 w-12 rounded"
            />

            <!-- Details -->
            <div class="flex flex-col gap-1">
              <h2 class="text-foreground text-lg font-semibold">
                {integration.name}
              </h2>
              <p class="text-muted-foreground text-sm">
                {integration.description}
              </p>
              <span class="text-muted-foreground text-xs">
                Version {integration.version}
              </span>
            </div>
          </div>

          <!-- Right: Add button -->
          <Button onclick={() => handleAddClick(integration)}>
            Add Integration
          </Button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<!-- Configuration Modal -->
<Dialog bind:open={isModalOpen}>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>{selectedIntegration?.name}</DialogTitle>
      <DialogDescription>
        Configure your {selectedIntegration?.name} integration
      </DialogDescription>
    </DialogHeader>

    <div class="py-4">
      <Input
        bind:value={configValue}
        placeholder="Enter configuration value"
        disabled={isSubmitting}
      />
    </div>

    <DialogFooter>
      <Button
        variant="outline"
        onclick={handleModalCancel}
        disabled={isSubmitting}
      >
        Cancel
      </Button>
      <Button onclick={handleModalSubmit} disabled={isSubmitting}>
        {isSubmitting ? 'Adding...' : 'Add Integration'}
      </Button>
    </DialogFooter>
  </DialogContent>
</Dialog>
