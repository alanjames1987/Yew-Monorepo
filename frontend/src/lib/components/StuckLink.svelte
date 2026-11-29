<!--
  "Stuck?" link to answers.yewsearch.com, a public page that answers
  questions about Yew Search from its own docs. A plain link: nothing is
  sent anywhere unless the user clicks it.
-->
<script lang="ts">
  import { LifeBuoy } from 'lucide-svelte';

  import { ANSWERS_URL } from '$lib/answers';
</script>

<a
  href={ANSWERS_URL}
  target="_blank"
  rel="noopener noreferrer"
  class="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex items-center gap-1.5 rounded-sm text-sm focus-visible:ring-2 focus-visible:outline-none"
>
  <LifeBuoy class="h-4 w-4" />
  Stuck? Ask about Yew Search
</a>
