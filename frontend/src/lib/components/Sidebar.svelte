<script lang="ts">
  import {
    Home,
    Search,
    User,
    Palette,
    Layers,
    Puzzle,
    Settings,
    KeyRound,
  } from 'lucide-svelte';
  import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarMenu,
    SidebarMenuItem,
    SidebarMenuButton,
  } from '$lib/components/ui/sidebar';
  import { themeStore, type Theme } from '$lib/stores/theme';

  // Navigation links
  const navLinks = [
    { href: '/#/search', label: 'Search', icon: Search },
    { href: '/#/integration', label: 'Integrations', icon: Puzzle },
    { href: '/#/user-integration', label: 'User Integrations', icon: Settings },
    { href: '/#/user', label: 'User', icon: User },
    { href: '/#/user-session', label: 'User Sessions', icon: KeyRound },
  ];

  // Theme toggle
  const toggleTheme = () => {
    const next: Theme = $themeStore === 'dark' ? 'light' : 'dark';
    themeStore.setTheme(next);
  };

  // Check if link is active
  function isActive(linkPath: string): boolean {
    return window.location.hash === linkPath;
  }
</script>

<Sidebar>
  <SidebarContent>
    <!-- Navigation Section -->
    <SidebarGroup>
      <SidebarMenu>
        {#each navLinks as link}
          <SidebarMenuItem>
            <SidebarMenuButton isActive={isActive(link.href)}>
              {#snippet child({ props })}
                <a href={link.href} {...props}>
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

  <!-- Footer Section -->
  <SidebarFooter>
    <SidebarMenu>
      <!-- Theme Toggle -->
      <SidebarMenuItem>
        <SidebarMenuButton onclick={toggleTheme}>
          <span class="text-xl">{$themeStore === 'dark' ? '🌙' : '☀️'}</span>
          <span>{$themeStore === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  </SidebarFooter>
</Sidebar>
