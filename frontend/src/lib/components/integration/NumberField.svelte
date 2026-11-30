<script lang="ts">
  import { Input } from '$lib/components/ui/input';

  interface Props {
    field: {
      name: string;
      label: string;
      placeholder?: string;
      required?: boolean;
      helpText?: string;
    };
    // Kept as a string like every other field: a number input binds a number
    // (or null when empty), and the form treats a falsy 0 as missing. The
    // backend coerces with Number().
    value: string;
    error?: string;
  }

  let { field, value = $bindable(''), error }: Props = $props();
</script>

<div class="space-y-2">
  <label for={field.name} class="text-sm font-medium">
    {field.label}
    {#if field.required}
      <span class="text-destructive">*</span>
    {/if}
  </label>

  <Input
    id={field.name}
    type="number"
    step="any"
    bind:value={
      () => value, (v) => (value = v === null || v === undefined ? '' : `${v}`)
    }
    placeholder={field.placeholder}
    class={error ? 'border-destructive' : ''}
  />

  {#if field.helpText}
    <p class="text-muted-foreground text-xs">{field.helpText}</p>
  {/if}

  {#if error}
    <p class="text-destructive text-xs">{error}</p>
  {/if}
</div>
