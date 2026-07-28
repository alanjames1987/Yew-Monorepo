<script lang="ts">
  import { Switch } from '$lib/components/ui/switch';

  interface Props {
    field: {
      name: string;
      label: string;
      helpText?: string;
      required?: boolean;
    };
    value: boolean;
    error?: string;
  }

  let { field, value = $bindable(false), error }: Props = $props();
</script>

<div class="space-y-2">
  <div class="flex items-center justify-between gap-4">
    <label for={field.name} class="text-sm font-medium">
      {field.label}
      {#if field.required}
        <span class="text-destructive">*</span>
      {/if}
    </label>

    <Switch id={field.name} bind:checked={value} />
  </div>

  {#if field.helpText}
    <p class="text-muted-foreground text-xs">{field.helpText}</p>
  {/if}

  {#if error}
    <p class="text-destructive text-xs">{error}</p>
  {/if}
</div>
