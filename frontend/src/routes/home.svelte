<script>
  import { SidebarTrigger } from '$lib/components/ui/sidebar';

  let links = [
    {
      url: '',
      name: 'Home',
    },

    {
      url: 'login',
      name: 'Login',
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
      url: 'integration',
      name: 'Integration',
    },

    {
      url: 'user-integration',
      name: 'User Integration',
    },

    {
      url: 'user-integration/test',
      name: 'User Integration By Id',
    },

    {
      url: 'user-session',
      name: 'User Session',
    },
  ];
</script>

<div class="bg-background text-foreground mx-auto min-h-screen max-w-4xl p-6">
  <div class="mb-4">
    <SidebarTrigger />
  </div>
  Test

  {#each links as link}
    <a
      href="#/{link.url}"
      class="text-primary visited:text-primary/70 mb-1 block cursor-pointer text-xl hover:underline"
    >
      {link.name}
    </a>
  {/each}
</div>
