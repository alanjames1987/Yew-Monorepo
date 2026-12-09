<script lang="ts">
  import { push } from 'svelte-spa-router';
  import {
    Search,
    History,
    Puzzle,
    Settings,
    ListChecks,
    Cpu,
    MessageSquareText,
    Bot,
    ListOrdered,
    Quote,
    User,
    Users,
    Building2,
    UsersRound,
    KeyRound,
    KeySquare,
    ShieldCheck,
    SlidersHorizontal,
    LogOut,
    LifeBuoy,
    Sun,
    Moon,
    Monitor,
  } from 'lucide-svelte';
  import { ANSWERS_URL } from '$lib/answers';

  import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarHeader,
    SidebarGroup,
    SidebarGroupLabel,
    SidebarMenu,
    SidebarMenuItem,
    SidebarMenuButton,
    SidebarTrigger,
    SidebarSeparator,
    useSidebar,
  } from '$lib/components/ui/sidebar';

  import { themeStore, type Theme } from '$lib/stores/theme';
  import { authStore } from '$lib/stores/auth';
  import { permissionsStore, canAny } from '$lib/stores/permissions';

  import { config } from '$lib/config';
  import { onMount } from 'svelte';

  // Get sidebar context
  const sidebar = useSidebar();

  // Navigation links grouped by category
  const searchLinks = [
    { href: '/#/search', label: 'Search', icon: Search },
    {
      href: '/#/search-query',
      label: 'Search History',
      needs: ['searchQuery.readMany'],
      icon: History,
    },
  ];

  const configLinks = [
    {
      href: '/#/embedding-config',
      // only for people who can change them
      needs: [
        'embeddingConfig.createOne',
        'embeddingConfig.updateOne',
        'embeddingConfig.deleteOne',
      ],
      label: 'Embedding Configs',
      icon: Cpu,
    },
    {
      href: '/#/rag-config',
      // only for people who can change them
      needs: [
        'ragConfig.createOne',
        'ragConfig.updateOne',
        'ragConfig.deleteOne',
      ],
      label: 'Summary Configs',
      icon: MessageSquareText,
    },
    {
      href: '/#/agent-config',
      // only for people who can change them
      needs: [
        'agentConfig.createOne',
        'agentConfig.updateOne',
        'agentConfig.deleteOne',
      ],
      label: 'Agent Configs',
      icon: Bot,
    },
    {
      href: '/#/rerank-config',
      // only for people who can change them
      needs: [
        'rerankConfig.createOne',
        'rerankConfig.updateOne',
        'rerankConfig.deleteOne',
      ],
      label: 'Rerank Configs',
      icon: ListOrdered,
    },
    {
      href: '/#/citation-config',
      // only for people who can change them
      needs: [
        'citationConfig.createOne',
        'citationConfig.updateOne',
        'citationConfig.deleteOne',
      ],
      label: 'Citation Configs',
      icon: Quote,
    },
  ];

  const integrationLinks = [
    {
      href: '/#/integration',
      label: 'Browse Integrations',
      needs: ['userIntegration.createOne'],
      icon: Puzzle,
    },
    {
      href: '/#/user-integration',
      label: 'My Integrations',
      needs: ['userIntegration.readMany'],
      icon: Settings,
    },
    {
      href: '/#/task',
      label: 'Tasks',
      needs: ['userIntegrationContentTask.readMany'],
      icon: ListChecks,
    },
  ];

  const accountLinks = [
    { href: '/#/user-setting', label: 'Settings', icon: SlidersHorizontal },
    { href: '/#/user', label: 'Profile', icon: User },
    {
      href: '/#/user-session',
      label: 'Sessions',
      needs: ['userSession.readMany'],
      icon: KeyRound,
    },
    {
      href: '/#/api-key',
      label: 'API Keys',
      needs: ['apiKey.readMany'],
      icon: KeySquare,
    },
    {
      href: '/#/oauth-consent',
      label: 'OAuth Tokens',
      needs: ['oauthConsent.readMany'],
      icon: ShieldCheck,
    },
  ];

  // For admins: managing people, organizations and teams
  const adminLinks = [
    {
      href: '/#/users',
      label: 'Users',
      needs: [
        'user.createOne',
        'user.updateOne.others',
        'invitation.createOne',
      ],
      icon: Users,
    },
    {
      href: '/#/organization',
      label: 'Organizations',
      needs: [
        'organization.updateOne',
        'organizationUser.createOne',
        'teamGrant.readMany',
      ],
      icon: Building2,
    },
    {
      href: '/#/team',
      label: 'Teams',
      needs: ['team.createOne', 'teamUser.createOne', 'teamGrant.readMany'],
      icon: UsersRound,
    },
  ];

  // A link without `needs` is for everyone; otherwise the user's teams must
  // allow one of them (Trello 8rgMr2wW). Nothing gated shows until loaded.
  type NavLink = { href: string; needs?: readonly string[] };
  function allowed<T extends NavLink>(
    links: T[],
    permissions: string[] | null,
  ): T[] {
    return links.filter(
      (link) => !link.needs || canAny(permissions, link.needs),
    );
  }

  $: visibleSearchLinks = allowed(searchLinks, $permissionsStore);
  $: visibleConfigLinks = allowed(configLinks, $permissionsStore);
  $: visibleIntegrationLinks = allowed(integrationLinks, $permissionsStore);
  $: visibleAdminLinks = allowed(adminLinks, $permissionsStore);
  $: visibleAccountLinks = allowed(accountLinks, $permissionsStore);

  // Theme icons
  const themeIcons = {
    light: Sun,
    dark: Moon,
    system: Monitor,
  };

  // Toggle theme
  const toggleTheme = () => {
    const next: Theme = $themeStore === 'dark' ? 'light' : 'dark';
    themeStore.setTheme(next);
  };

  // Logout handler
  const handleLogout = async () => {
    try {
      // Delete the current session
      await fetch(`${config.BACKEND_URL}/v1/user-session/me`, {
        method: 'DELETE',
        credentials: 'include',
      });

      // Clear auth state regardless of response
      authStore.clearAuth();

      // Redirect to login
      push('/login');
    } catch (error) {
      console.error('Logout error:', error);
      // Still clear auth and redirect even on error
      authStore.clearAuth();
      push('/login');
    }
  };

  // Check if link is active
  function isActive(linkPath: string): boolean {
    return window.location.hash === linkPath;
  }

  // Close mobile sidebar on navigation
  const handleNavClick = () => {
    if (sidebar.isMobile) {
      sidebar.setOpenMobile(false);
    }
  };

  // Get current theme icon
  $: ThemeIcon = themeIcons[$themeStore] || Sun;

  // Get theme label
  $: themeLabel = $themeStore === 'dark' ? 'Dark Mode' : 'Light Mode';
</script>

<Sidebar collapsible="icon">
  <!-- Header with toggle button and branding -->
  <SidebarHeader class="border-sidebar-border border-b">
    <div class="flex items-center gap-2">
      <SidebarTrigger />
      <!-- invisible, not just transparent, when collapsed: otherwise the
           hidden link could still be clicked or tabbed to -->
      <a
        href="/#/search"
        on:click={handleNavClick}
        class="flex items-center gap-2 overflow-hidden transition-opacity group-data-[collapsible=icon]:invisible group-data-[collapsible=icon]:opacity-0"
      >
        <span class="truncate text-lg font-semibold">Yew Search</span>
      </a>
    </div>
  </SidebarHeader>

  <SidebarContent>
    <!-- Search Section -->
    <SidebarGroup>
      <SidebarGroupLabel>Search</SidebarGroupLabel>
      <SidebarMenu>
        {#each visibleSearchLinks as link}
          <SidebarMenuItem>
            <SidebarMenuButton
              isActive={isActive(link.href)}
              tooltipContent={link.label}
            >
              {#snippet child({ props })}
                <a href={link.href} on:click={handleNavClick} {...props}>
                  <link.icon class="h-5 w-5" />
                  <span>{link.label}</span>
                </a>
              {/snippet}
            </SidebarMenuButton>
          </SidebarMenuItem>
        {/each}
      </SidebarMenu>
    </SidebarGroup>

    <!-- Configs Section -->
    {#if visibleConfigLinks.length}
      <SidebarGroup>
        <SidebarGroupLabel>Configs</SidebarGroupLabel>
        <SidebarMenu>
          {#each visibleConfigLinks as link}
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive={isActive(link.href)}
                tooltipContent={link.label}
              >
                {#snippet child({ props })}
                  <a href={link.href} on:click={handleNavClick} {...props}>
                    <link.icon class="h-5 w-5" />
                    <span>{link.label}</span>
                  </a>
                {/snippet}
              </SidebarMenuButton>
            </SidebarMenuItem>
          {/each}
        </SidebarMenu>
      </SidebarGroup>
    {/if}

    <!-- Integrations Section -->
    {#if visibleIntegrationLinks.length}
      <SidebarGroup>
        <SidebarGroupLabel>Integrations</SidebarGroupLabel>
        <SidebarMenu>
          {#each visibleIntegrationLinks as link}
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive={isActive(link.href)}
                tooltipContent={link.label}
              >
                {#snippet child({ props })}
                  <a href={link.href} on:click={handleNavClick} {...props}>
                    <link.icon class="h-5 w-5" />
                    <span>{link.label}</span>
                  </a>
                {/snippet}
              </SidebarMenuButton>
            </SidebarMenuItem>
          {/each}
        </SidebarMenu>
      </SidebarGroup>
    {/if}

    <!-- Admin Section -->
    {#if visibleAdminLinks.length}
      <SidebarGroup>
        <SidebarGroupLabel>Admin</SidebarGroupLabel>
        <SidebarMenu>
          {#each visibleAdminLinks as link}
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive={isActive(link.href)}
                tooltipContent={link.label}
              >
                {#snippet child({ props })}
                  <a href={link.href} on:click={handleNavClick} {...props}>
                    <link.icon class="h-5 w-5" />
                    <span>{link.label}</span>
                  </a>
                {/snippet}
              </SidebarMenuButton>
            </SidebarMenuItem>
          {/each}
        </SidebarMenu>
      </SidebarGroup>
    {/if}

    <!-- Account Section -->
    <SidebarGroup>
      <SidebarGroupLabel>Account</SidebarGroupLabel>
      <SidebarMenu>
        {#each visibleAccountLinks as link}
          <SidebarMenuItem>
            <SidebarMenuButton
              isActive={isActive(link.href)}
              tooltipContent={link.label}
            >
              {#snippet child({ props })}
                <a href={link.href} on:click={handleNavClick} {...props}>
                  <link.icon class="h-5 w-5" />
                  <span>{link.label}</span>
                </a>
              {/snippet}
            </SidebarMenuButton>
          </SidebarMenuItem>
        {/each}
      </SidebarMenu>
    </SidebarGroup>
  </SidebarContent>

  <!-- Separator before footer -->
  <SidebarSeparator />

  <!-- Footer Section -->
  <SidebarFooter class="bg-sidebar-accent/50 mt-auto">
    <SidebarMenu>
      <!-- Stuck? Opens answers.yewsearch.com in a new tab. -->
      <SidebarMenuItem>
        <SidebarMenuButton tooltipContent="Stuck? Ask about Yew Search">
          {#snippet child({ props })}
            <a
              href={ANSWERS_URL}
              target="_blank"
              rel="noopener noreferrer"
              {...props}
            >
              <LifeBuoy class="h-5 w-5" />
              <span>Stuck? Ask about Yew Search</span>
            </a>
          {/snippet}
        </SidebarMenuButton>
      </SidebarMenuItem>

      <!-- Theme Toggle -->
      <SidebarMenuItem>
        <SidebarMenuButton onclick={toggleTheme} tooltipContent={themeLabel}>
          <ThemeIcon class="h-5 w-5" />
          <span>{themeLabel}</span>
        </SidebarMenuButton>
      </SidebarMenuItem>

      <!-- Logout Button -->
      <SidebarMenuItem>
        <SidebarMenuButton onclick={handleLogout} tooltipContent="Logout">
          <LogOut class="h-5 w-5" />
          <span>Logout</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  </SidebarFooter>
</Sidebar>
