<script lang="ts">
  // Shared "Sources" footer for cited sources, used identically under the
  // search summary card and under the agent answer. A source links the same
  // way search results do: external-display integrations open the real URL;
  // internal (or no usable URL) open the content sidebar via onOpenContent.
  interface CitedSource {
    id: string;
    integrationDomain: string;
    title: string | null;
    url: string | null;
    snippet: string;
    score: number;
  }

  let {
    sources,
    integrationCatalog,
    onOpenContent,
  }: {
    sources: CitedSource[];
    integrationCatalog: Record<string, { display: 'external' | 'internal' }>;
    onOpenContent: (arg: { id: string; title: string }) => void;
  } = $props();
</script>

{#if sources.length > 0}
  <div class="border-border/60 mt-4 border-t pt-3">
    <p
      class="text-muted-foreground mb-2 text-xs font-medium tracking-wide uppercase"
    >
      Sources
    </p>
    <ol class="space-y-2">
      {#each sources as source, i (source.id)}
        {@const srcDisplay =
          integrationCatalog[source.integrationDomain]?.display ?? 'external'}
        {@const srcUrl = source.url && source.url !== '#' ? source.url : null}
        <li class="flex gap-2 text-xs">
          <span class="text-muted-foreground shrink-0 font-mono">[{i + 1}]</span
          >
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              {#if srcDisplay === 'external' && srcUrl}
                <a
                  href={srcUrl}
                  target="_blank"
                  class="text-primary truncate font-medium hover:underline"
                >
                  {source.title || source.integrationDomain}
                </a>
              {:else}
                <button
                  type="button"
                  onclick={() =>
                    onOpenContent({
                      id: source.id,
                      title: source.title || source.integrationDomain,
                    })}
                  class="text-primary cursor-pointer truncate text-left font-medium hover:underline"
                >
                  {source.title || source.integrationDomain}
                </button>
              {/if}
              <span
                class="text-muted-foreground shrink-0 tabular-nums"
                title="Support confidence"
              >
                {Math.round(source.score * 100)}%
              </span>
            </div>
            {#if source.snippet}
              <p class="text-muted-foreground mt-0.5 line-clamp-2">
                {source.snippet}
              </p>
            {/if}
          </div>
        </li>
      {/each}
    </ol>
  </div>
{/if}
