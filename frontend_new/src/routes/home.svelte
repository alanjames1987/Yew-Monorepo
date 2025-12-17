<script>
  import Sidebar from '$lib/components/Sidebar.svelte';
  import SidebarToggle from '$lib/components/SidebarToggle.svelte';

  let sidebarOpen = $state(false);
  let currentPath = $state(window.location.hash || '#/');

  $effect(() => {
    const handler = () => {
      currentPath = window.location.hash || '#/';
    };
    window.addEventListener('hashchange', handler);
    return () => window.removeEventListener('hashchange', handler);
  });

  let links = [
    {
      url: '',
      name: 'Home',
    },
    {
      url: 'integration',
      name: 'Integration',
    },
    {
      url: 'login',
      name: 'Login',
    },
    {
      url: 'user-integration/test',
      name: 'User Integration By Id',
    },
    {
      url: 'user-integration',
      name: 'User Integration',
    },
    {
      url: 'user',
      name: 'User',
    },

    {
      url: 'search',
      name: 'Search',
    },

    {
      url: 'elements',
      name: 'Elements',
    },
  ];
</script>

<SidebarToggle onClick={() => (sidebarOpen = true)} />
<Sidebar isOpen={sidebarOpen} onClose={() => (sidebarOpen = false)} {currentPath} />

<div class="mx-auto min-h-screen max-w-4xl bg-background p-6 text-foreground">
  Test

  {#each links as link}
    <a
      href="#/{link.url}"
      class="mb-1 block cursor-pointer text-xl text-primary visited:text-primary/70 hover:underline"
    >
      {link.name}
    </a>
  {/each}
</div>
