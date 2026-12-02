<script lang="ts">
  import * as Pagination from '$lib/components/ui/pagination';

  let {
    page,
    total,
    perPage,
    onPageChange,
  }: {
    page: number;
    total: number;
    perPage: number;
    onPageChange: (page: number) => void;
  } = $props();
</script>

{#if total > perPage}
  <div class="mt-8">
    <Pagination.Root count={total} {page} {perPage} {onPageChange}>
      {#snippet children({ pages, currentPage })}
        <Pagination.Content>
          <Pagination.Item>
            <Pagination.Previous />
          </Pagination.Item>
          {#each pages as page (page.key)}
            {#if page.type === 'ellipsis'}
              <Pagination.Item>
                <Pagination.Ellipsis />
              </Pagination.Item>
            {:else}
              <Pagination.Item>
                <Pagination.Link {page} isActive={currentPage === page.value}>
                  {page.value}
                </Pagination.Link>
              </Pagination.Item>
            {/if}
          {/each}
          <Pagination.Item>
            <Pagination.Next />
          </Pagination.Item>
        </Pagination.Content>
      {/snippet}
    </Pagination.Root>
  </div>
{/if}
