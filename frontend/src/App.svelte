<script lang="ts">
  import Router from 'svelte-spa-router';
  import { wrap } from 'svelte-spa-router/wrap';
  import { push } from 'svelte-spa-router';
  import { onMount } from 'svelte';
  import { themeStore } from '$lib/stores/theme';
  import { authStore } from '$lib/stores/auth';
  import { SidebarProvider, SidebarTrigger } from '$lib/components/ui/sidebar';
  import Sidebar from '$lib/components/Sidebar.svelte';

  import Home from './routes/home.svelte';
  import Integration from './routes/integration.svelte';
  import Login from './routes/login.svelte';
  import User from './routes/user.svelte';
  import UserIntegration from './routes/user-integration.svelte';
  import UserIntegrationById from './routes/user-integration-by-id.svelte';
  import UserSession from './routes/user-session.svelte';
  import Search from './routes/search.svelte';

  // Auth guard function that checks authentication before allowing route access
  async function authGuard(): Promise<boolean> {
    const isAuthenticated = await authStore.checkAuth();

    if (!isAuthenticated) {
      push('/login');
      return false;
    }

    return true;
  }

  const routes = {
    '/': wrap({ component: Home as any, conditions: [authGuard] }),
    '/integration': wrap({
      component: Integration as any,
      conditions: [authGuard],
    }),
    '/login': Login as any,
    '/user': wrap({ component: User as any, conditions: [authGuard] }),
    '/user-integration': wrap({
      component: UserIntegration as any,
      conditions: [authGuard],
    }),
    '/user-integration/:id': wrap({
      component: UserIntegrationById as any,
      conditions: [authGuard],
    }),
    '/user-session': wrap({
      component: UserSession as any,
      conditions: [authGuard],
    }),
    '/search': wrap({ component: Search as any, conditions: [authGuard] }),
  };

  onMount(() => {
    themeStore.initialize();
  });
</script>

<SidebarProvider open={true}>
  <Sidebar />

  <!-- Main content area with mobile header -->
  <div class="flex flex-1 flex-col">
    <!-- Mobile-only header with trigger -->
    <header
      class="bg-background border-border sticky top-0 z-50 flex items-center gap-2 border-b p-3 md:hidden"
    >
      <SidebarTrigger />
      <div class="flex items-center gap-2">
        <span class="text-lg font-semibold">Yew Search</span>
      </div>
    </header>

    <!-- Page content -->
    <main class="flex-1">
      <Router {routes} />
    </main>
  </div>
</SidebarProvider>
