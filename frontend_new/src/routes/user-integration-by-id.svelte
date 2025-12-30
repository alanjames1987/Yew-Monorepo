<script lang="ts">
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
</script>

<SidebarToggle onClick={() => (sidebarOpen = true)} />
<Sidebar
  isOpen={sidebarOpen}
  onClose={() => (sidebarOpen = false)}
  {currentPath}
/>

<div class="bg-background text-foreground mx-auto min-h-screen max-w-4xl p-6">
  <h1 class="text-2xl font-bold">User Integration By Id</h1>
</div>
