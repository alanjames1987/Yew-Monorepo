<script lang="ts">
  import { Skeleton } from '$lib/components/ui/skeleton';
</script>

<div class="space-y-4">
  {#each Array(3) as _}
    <div class="border-border flex items-center justify-between border-b py-4">
      <div class="space-y-2">
        <Skeleton class="h-5 w-32" />
        <Skeleton class="h-4 w-48" />
      </div>
      <Skeleton class="h-9 w-20" />
    </div>
  {/each}
</div>
