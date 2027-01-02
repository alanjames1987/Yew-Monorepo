<script lang="ts">
  import Router, { location } from 'svelte-spa-router';
  import { wrap } from 'svelte-spa-router/wrap';
  import { push } from 'svelte-spa-router';
  import { onMount, type Component, type ComponentType } from 'svelte';
  import { themeStore } from '$lib/stores/theme';
  import { authStore } from '$lib/stores/auth';
  import { ensureActiveOrganization } from '$lib/active-organization';
  import { toast } from 'svelte-sonner';
  import { sidebarOpenStore } from '$lib/stores/sidebar';
  import { SidebarProvider, SidebarTrigger } from '$lib/components/ui/sidebar';
  import Sidebar from '$lib/components/Sidebar.svelte';
  import TutorialHost from '$lib/components/tutorial/TutorialHost.svelte';
  import { createTutorialAdapter } from '$lib/tutorial/tutorial.svelte';
  import { tutorialRegistry } from '$lib/tutorial/tutorials';

  import Home from './routes/home.svelte';
  import Integration from './routes/integration.svelte';
  import Login from './routes/login.svelte';
  import User from './routes/user.svelte';
  import Users from './routes/users.svelte';
  import Organization from './routes/organization.svelte';
  import OrganizationById from './routes/organization-by-id.svelte';
  import Team from './routes/team.svelte';
  import TeamById from './routes/team-by-id.svelte';
  import UserIntegration from './routes/user-integration.svelte';
  import UserIntegrationById from './routes/user-integration-by-id.svelte';
  import UserSession from './routes/user-session.svelte';
  import OauthConsent from './routes/oauth-consent.svelte';
  import OauthRegister from './routes/oauth-register.svelte';
  import OauthApprove from './routes/oauth-approve.svelte';
  import Search from './routes/search.svelte';
  import EmbeddingConfig from './routes/embedding-config.svelte';
  import RagConfig from './routes/rag-config.svelte';
  import AgentConfig from './routes/agent-config.svelte';
  import RerankConfig from './routes/rerank-config.svelte';
  import CitationConfig from './routes/citation-config.svelte';
  import UserSetting from './routes/user-setting.svelte';
  import ApiKey from './routes/api-key.svelte';
  import Task from './routes/task.svelte';
  import SearchQueryHistory from './routes/search-query.svelte';
  import SignUp from './routes/sign-up.svelte';
  import Invite from './routes/invite.svelte';

  // Auth guard function that checks authentication before allowing route
  // access, and that the address names an organization the person is in
  // (Trello ejNdM3Ei), so every page loads inside one
  async function authGuard(): Promise<boolean> {
    const isAuthenticated = await authStore.checkAuth();

    if (!isAuthenticated) {
      push('/login');
      return false;
    }

    const organization = await ensureActiveOrganization();
    if (organization === 'not-a-member') {
      toast.error("You're not a member of that organization", {
        description: 'Showing one you are in instead.',
      });
    } else if (organization === 'none') {
      toast.error("You aren't in an organization", {
        description: 'Ask someone in one for an invitation.',
      });
    }

    return true;
  }

  // svelte-spa-router 4 is typed for Svelte 4 class components. Svelte 5
  // components work with it at runtime, so the type is converted once here.
  function page(component: Component<never>): ComponentType {
    return component as unknown as ComponentType;
  }

  const routes = {
    '/': wrap({ component: page(Home), conditions: [authGuard] }),
    '/integration': wrap({
      component: page(Integration),
      conditions: [authGuard],
    }),
    '/login': page(Login),
    '/sign-up': page(SignUp),
    // First-run setup's old address, from before it became sign-up
    '/bootstrap': wrap({
      component: page(SignUp),
      conditions: [
        () => {
          push('/sign-up');
          return false;
        },
      ],
    }),
    // Unguarded: an invitation link works signed in or out
    '/invite/:id': page(Invite),
    '/user': wrap({ component: page(User), conditions: [authGuard] }),
    '/users': wrap({ component: page(Users), conditions: [authGuard] }),
    '/organization': wrap({
      component: page(Organization),
      conditions: [authGuard],
    }),
    '/organization/:id': wrap({
      component: page(OrganizationById),
      conditions: [authGuard],
    }),
    '/team': wrap({
      component: page(Team),
      conditions: [authGuard],
    }),
    '/team/:id': wrap({
      component: page(TeamById),
      conditions: [authGuard],
    }),
    '/api-key': wrap({ component: page(ApiKey), conditions: [authGuard] }),
    '/task': wrap({ component: page(Task), conditions: [authGuard] }),
    '/user-integration': wrap({
      component: page(UserIntegration),
      conditions: [authGuard],
    }),
    '/user-integration/:id': wrap({
      component: page(UserIntegrationById),
      conditions: [authGuard],
    }),
    '/user-session': wrap({
      component: page(UserSession),
      conditions: [authGuard],
    }),
    '/oauth-consent': wrap({
      component: page(OauthConsent),
      conditions: [authGuard],
    }),
    // Unguarded - see oauth-register.svelte's own comment for why.
    '/oauth-register': page(OauthRegister),
    // Unguarded - see oauth-approve.svelte's own comment for why.
    '/oauth-approve': page(OauthApprove),
    '/search': wrap({ component: page(Search), conditions: [authGuard] }),
    '/embedding-config': wrap({
      component: page(EmbeddingConfig),
      conditions: [authGuard],
    }),
    '/rag-config': wrap({
      component: page(RagConfig),
      conditions: [authGuard],
    }),
    '/agent-config': wrap({
      component: page(AgentConfig),
      conditions: [authGuard],
    }),
    '/rerank-config': wrap({
      component: page(RerankConfig),
      conditions: [authGuard],
    }),
    '/citation-config': wrap({
      component: page(CitationConfig),
      conditions: [authGuard],
    }),
    '/user-setting': wrap({
      component: page(UserSetting),
      conditions: [authGuard],
    }),
    '/search-query': wrap({
      component: page(SearchQueryHistory),
      conditions: [authGuard],
    }),
  };

  // Check if current route should show sidebar
  $: isAuthFreePage =
    $location === '/login' ||
    $location === '/bootstrap' ||
    $location === '/sign-up' ||
    $location.startsWith('/invite/');

  const tutorialAdapter = createTutorialAdapter(tutorialRegistry);

  // Won't re-show a tutorial the person already completed or explicitly
  // skipped, in any organization (see TutorialAdapter.startIfNotDone).
  // Still only attempted once per authenticated session, regardless of
  // outcome.
  let tutorialStarted = false;
  authStore.subscribe((state) => {
    // Signed in at login, the store holds the user (its id); on a page
    // load, the session (its userId, beside the session's own id)
    const user = state.user as { id: string; userId?: string } | null;
    const userId = user?.userId ?? user?.id;
    if (state.isAuthenticated && userId && !tutorialStarted) {
      tutorialStarted = true;
      tutorialAdapter.startIfNotDone('firstTimeSetup', userId);
    }
  });

  onMount(() => {
    themeStore.initialize();
  });
</script>

{#if isAuthFreePage}
  <!-- Login page without sidebar -->
  <div class="flex min-h-screen w-full">
    <main class="flex-1">
      <Router {routes} />
    </main>
  </div>
{:else}
  <!-- Authenticated pages with sidebar -->
  <SidebarProvider bind:open={$sidebarOpenStore}>
    <Sidebar />

    <!-- Main content area with mobile header -->
    <!-- min-w-0 on both flex-1 children below: a flex item's default
         min-width is auto, which lets it refuse to shrink smaller than
         its content's intrinsic width even with flex-1 set - wide,
         non-wrapping content anywhere inside (e.g. search's filter row)
         was pushing this whole column, and therefore the page, wider
         than the viewport on mobile instead of actually shrinking to
         fit. See Trello Coise03i. -->
    <div class="flex h-screen min-w-0 flex-1 flex-col">
      <!-- Mobile-only header with trigger -->
      <header
        class="bg-background border-border sticky top-0 z-50 flex items-center gap-2 border-b p-3 md:hidden"
      >
        <SidebarTrigger />
        <a href="/#/search" class="flex items-center gap-2">
          <img src="/images/logo-long.png" alt="Canknowpy" class="h-7 w-auto" />
        </a>
      </header>

      <!-- Page content -->
      <!-- relative: without a positioned ancestor somewhere between here
           and <body>, an absolutely-positioned descendant with no
           explicit top/left (e.g. a sr-only accessibility span with no
           coordinates of its own) falls back to <body> as its containing
           block, landing at its "static position" - wherever it would sit
           in the FULL, unclipped content height, not the visible
           viewport. That reserves real layout space in <body>'s own box,
           producing a second, page-level scrollbar this overflow-auto was
           supposed to prevent entirely. Confirmed the hard way: the
           search page's Pagination "More pages" sr-only span had no
           positioned ancestor until here, so its ~2000px static position
           inside the results list was forcing <html>/<body> to scroll
           too, on top of this element's own (correctly working)
           internal scroll. `relative` makes this the containing block
           for any such descendant instead, so it's correctly contained
           within the one scrollable area that's supposed to exist. -->
      <main class="relative min-w-0 flex-1 overflow-auto">
        <Router {routes} />
      </main>
    </div>
  </SidebarProvider>

  <TutorialHost />
{/if}
