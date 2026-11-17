<script lang="ts">
  import ChatModelConfigPage from '$lib/components/ChatModelConfigPage.svelte';
</script>

<ChatModelConfigPage
  resource="rag-config"
  title="Summary Configs"
  itemTitle="Summary Config"
  noun="summary config"
  description="Models that turn search results into answers."
  promptPlaceholder="A personality for answers, e.g. Answer briefly and say which document each fact came from."
/>
