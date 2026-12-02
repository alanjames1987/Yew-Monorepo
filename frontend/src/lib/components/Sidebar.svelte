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

  import { config } from '$lib/config';
  import { onMount } from 'svelte';

  // Get sidebar context
  const sidebar = useSidebar();

  // Navigation links grouped by category
  const searchLinks = [
    { href: '/#/search', label: 'Search', icon: Search },
    { href: '/#/search-query', label: 'Search History', icon: History },
  ];

  const configLinks = [
    {
      href: '/#/embedding-config',
      label: 'Embedding Configs',
      icon: Cpu,
    },
    {
      href: '/#/rag-config',
      label: 'Summary Configs',
      icon: MessageSquareText,
    },
    {
      href: '/#/agent-config',
      label: 'Agent Configs',
      icon: Bot,
    },
    {
      href: '/#/rerank-config',
      label: 'Rerank Configs',
      icon: ListOrdered,
    },
    {
      href: '/#/citation-config',
      label: 'Citation Configs',
      icon: Quote,
    },
  ];

  const integrationLinks = [
    { href: '/#/integration', label: 'Browse Integrations', icon: Puzzle },
    { href: '/#/user-integration', label: 'My Integrations', icon: Settings },
    { href: '/#/task', label: 'Tasks', icon: ListChecks },
  ];

  const accountLinks = [
    { href: '/#/user-setting', label: 'Settings', icon: SlidersHorizontal },
    { href: '/#/user', label: 'Profile', icon: User },
    { href: '/#/user-session', label: 'Sessions', icon: KeyRound },
    { href: '/#/api-key', label: 'API Keys', icon: KeySquare },
    { href: '/#/oauth-consent', label: 'OAuth Tokens', icon: ShieldCheck },
  ];

  // No roles/admin concept yet (see docs/docs/backend/permissions.md) -
  // this is just a plain nav section, not gated behind anything.
  const adminLinks = [
    { href: '/#/users', label: 'Users', icon: Users },
    { href: '/#/organization', label: 'Organizations', icon: Building2 },
    { href: '/#/team', label: 'Teams', icon: UsersRound },
  ];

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
        {#each searchLinks as link}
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
    <SidebarGroup>
      <SidebarGroupLabel>Configs</SidebarGroupLabel>
      <SidebarMenu>
        {#each configLinks as link}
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

    <!-- Integrations Section -->
    <SidebarGroup>
      <SidebarGroupLabel>Integrations</SidebarGroupLabel>
      <SidebarMenu>
        {#each integrationLinks as link}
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

    <!-- Admin Section -->
    <SidebarGroup>
      <SidebarGroupLabel>Admin</SidebarGroupLabel>
      <SidebarMenu>
        {#each adminLinks as link}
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

    <!-- Account Section -->
    <SidebarGroup>
      <SidebarGroupLabel>Account</SidebarGroupLabel>
      <SidebarMenu>
        {#each accountLinks as link}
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
