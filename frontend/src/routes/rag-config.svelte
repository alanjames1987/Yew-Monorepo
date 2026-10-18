<script lang="ts">
  import ChatModelConfigPage from '$lib/components/ChatModelConfigPage.svelte';
</script>

<ChatModelConfigPage
  resource="rag-config"
  title="RAG Configs"
  itemTitle="RAG Config"
  noun="RAG config"
  description="Models that turn search results into answers. Choosing which config answers a search comes later."
  promptPlaceholder="A personality for answers, e.g. Answer briefly and say which document each fact came from."
/>
