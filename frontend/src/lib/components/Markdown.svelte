<script lang="ts">
  import { marked } from 'marked';
  import DOMPurify from 'dompurify';

  // RAG summaries and agent answers are plain LLM text, not structured
  // JSON - this only ever applies to that kind of free-text "answer"
  // field (never the thought/action lines or the raw query JSON blocks,
  // which already render as plain text / code respectively). See Trello
  // card IutyL3wi.
  //
  // Sanitized with DOMPurify before {@html} - this text can echo back
  // content from the user's own indexed data (e.g. an email body), so
  // it's never safe to trust as-is.
  let { text }: { text: string } = $props();

  let html = $derived(DOMPurify.sanitize(marked.parse(text) as string));
</script>

<div
  class="[&_a]:text-primary [&_blockquote]:text-muted-foreground [&_code]:bg-background [&_pre]:bg-background [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:italic [&_code]:rounded [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_h1]:mt-3 [&_h1]:mb-1 [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:mt-3 [&_h2]:mb-1 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:mt-2 [&_h3]:mb-1 [&_h3]:text-sm [&_h3]:font-semibold [&_li]:mb-1 [&_ol]:mb-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-2 [&_pre]:mb-2 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:p-2 [&_strong]:font-semibold [&_ul]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&>:first-child]:mt-0 [&>:last-child]:mb-0"
>
  <!-- eslint-disable-next-line svelte/no-at-html-tags -->
  {@html html}
</div>
