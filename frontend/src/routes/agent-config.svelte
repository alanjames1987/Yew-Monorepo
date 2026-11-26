<script lang="ts">
  import ChatModelConfigPage from '$lib/components/ChatModelConfigPage.svelte';
  import AgentServiceWarning from '$lib/components/AgentServiceWarning.svelte';
</script>

<ChatModelConfigPage
  resource="agent-config"
  title="Agent Configs"
  itemTitle="Agent Config"
  noun="agent config"
  description="Models for internal agent processes that run through the MCP server."
  promptPlaceholder="A personality for the agent, e.g. Work carefully and explain each step you take."
  showMaxSteps
>
  {#snippet notice()}
    <AgentServiceWarning />
  {/snippet}
</ChatModelConfigPage>
