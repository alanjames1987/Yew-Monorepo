<script lang="ts">
  import { PasswordInput } from '$lib/components/ui/password-input';

  interface Props {
    field: {
      name: string;
      label: string;
      placeholder?: string;
      required?: boolean;
      helpText?: string;
    };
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

  <PasswordInput
    id={field.name}
    bind:value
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
