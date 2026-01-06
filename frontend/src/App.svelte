<script lang="ts">
  import Router from 'svelte-spa-router';
  import { onMount } from 'svelte';
  import { themeStore } from '$lib/stores/theme';
  import { SidebarProvider } from '$lib/components/ui/sidebar';
  import Sidebar from '$lib/components/Sidebar.svelte';

  import Home from './routes/home.svelte';
  import Integration from './routes/integration.svelte';
  import Login from './routes/login.svelte';
  import User from './routes/user.svelte';
  import UserIntegration from './routes/user-integration.svelte';
  import UserIntegrationById from './routes/user-integration-by-id.svelte';
  import UserSession from './routes/user-session.svelte';
  import Search from './routes/search.svelte';

  const routes = {
    '/': Home,
    '/integration': Integration,
    '/login': Login,
    '/user': User,
    '/user-integration': UserIntegration,
    '/user-integration/:id': UserIntegrationById,
    '/user-session': UserSession,
    '/search': Search,
  };

  onMount(() => {
    themeStore.initialize();
  });
</script>

<SidebarProvider open={false}>
  <Sidebar />
  <main class="flex-1">
    <Router {routes} />
  </main>
</SidebarProvider>
