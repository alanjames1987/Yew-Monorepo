<script lang="ts">
  import AddOnWarning from '$lib/components/AddOnWarning.svelte';
</script>

<AddOnWarning
  statusPath="/v1/integration/crawler/service-status"
  name="web crawler"
  docsUrl="https://docs.yewsearch.com/docs/homelab/add-ons/web-crawler"
  notInstalledText="The web crawler is an add-on: it renders pages in a headless browser that runs in its own container. You can add a website, but nothing will be crawled until the add-on is installed."
  notRespondingText="Yew is set up to crawl, but the headless browser isn't answering. Crawls will fail until it's running again."
/>
