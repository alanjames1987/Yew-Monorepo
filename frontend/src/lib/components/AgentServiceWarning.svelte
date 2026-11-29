<script lang="ts">
  import AddOnWarning from '$lib/components/AddOnWarning.svelte';
</script>

<AddOnWarning
  statusPath="/v1/agent-config/service-status"
  name="agent"
  docsUrl="https://docs.yewsearch.com/homelab/add-ons/agent"
  notInstalledText="The agent is an add-on that runs in its own container. You can save agent configs, but searches can't use them until the agent is installed."
  notRespondingText="Yew Search is set up to use the agent, but the agent container isn't answering. Agent answers will fail until it's running again."
/>
