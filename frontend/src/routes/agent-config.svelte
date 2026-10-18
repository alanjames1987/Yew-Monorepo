<script lang="ts">
  import ChatModelConfigPage from '$lib/components/ChatModelConfigPage.svelte';
</script>

<ChatModelConfigPage
  resource="agent-config"
  title="Agent Configs"
  itemTitle="Agent Config"
  noun="agent config"
  description="Models for internal agent processes that run through the MCP server. How agents use these comes later."
  promptPlaceholder="A personality for the agent, e.g. Work carefully and explain each step you take."
  showMaxSteps
/>
