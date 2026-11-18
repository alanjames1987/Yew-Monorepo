<script lang="ts">
  import { Button } from '$lib/components/ui/button';
  import TextField from './TextField.svelte';
  import EmailField from './EmailField.svelte';
  import UrlField from './UrlField.svelte';
  import PasswordField from './PasswordField.svelte';
  import LinkField from './LinkField.svelte';
  import BooleanField from './BooleanField.svelte';

  interface Props {
    controlFlow: any[];
    onSubmit: (formData: Record<string, any>) => void;
    onCancel: () => void;
    submitLabel?: string;
    submittingLabel?: string;
    // Extra query params appended to any `link` field's URL (used to thread the
    // integration name through the OAuth authorize link).
    linkQueryParams?: Record<string, string>;
    // When false, `required` fields are not enforced. Used by the reconfigure
    // flow, where a blank field means "keep the current value" (the backend
    // merges and ignores empty fields) rather than "missing input".
    requireFields?: boolean;
  }

  let {
    controlFlow,
    onSubmit,
    onCancel,
    submitLabel = 'Add Integration',
    submittingLabel = 'Adding...',
    linkQueryParams,
    requireFields = true,
  }: Props = $props();

  // Initialize formData with default values for all fields
  function initializeFormData(): Record<string, any> {
    const data: Record<string, any> = {};
    for (const field of controlFlow) {
      // Skip display-only fields like 'link'
      if (field.type === 'link') continue;
      if (field.type === 'boolean') {
        data[field.name] = field.default ?? false;
        continue;
      }
      data[field.name] = '';
    }
    return data;
  }

  // State
  let formData = $state<Record<string, any>>(initializeFormData());
  let errors = $state<Record<string, string>>({});
  let isSubmitting = $state(false);

  // Helper functions
  function shouldShowField(field: any, formData: Record<string, any>): boolean {
    // For Phase 1, always show all fields
    // Phase 2 will implement conditional logic
    return true;
  }

  function validateField(field: any, value: any): string | null {
    // Boolean fields are never "missing" - false is a valid, deliberate value.
    if (field.type === 'boolean') return null;

    // Required validation (skipped in edit/reconfigure mode, where blank means
    // "keep current value").
    if (requireFields && field.required && !value) {
      return field.errorMessage || `${field.label} is required`;
    }

    if (!value) return null;

    // Email validation
    if (field.type === 'email') {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(value)) {
        return 'Please enter a valid email address';
      }
    }

    // URL validation
    if (field.type === 'url') {
      try {
        new URL(value);
      } catch {
        return 'Please enter a valid URL';
      }
    }

    return null;
  }

  function validateForm(): boolean {
    const newErrors: Record<string, string> = {};

    for (const field of controlFlow) {
      if (!shouldShowField(field, formData)) continue;

      const error = validateField(field, formData[field.name]);
      if (error) {
        newErrors[field.name] = error;
      }
    }

    errors = newErrors;
    return Object.keys(newErrors).length === 0;
  }

  function handleSubmit(event: Event) {
    event.preventDefault();

    if (!validateForm()) {
      return;
    }

    isSubmitting = true;
    onSubmit(formData);
  }
</script>

<form onsubmit={handleSubmit} class="space-y-4">
  {#each controlFlow as field}
    {#if shouldShowField(field, formData)}
      {#if field.type === 'text'}
        <TextField
          {field}
          bind:value={formData[field.name]}
          error={errors[field.name]}
        />
      {:else if field.type === 'email'}
        <EmailField
          {field}
          bind:value={formData[field.name]}
          error={errors[field.name]}
        />
      {:else if field.type === 'url'}
        <UrlField
          {field}
          bind:value={formData[field.name]}
          error={errors[field.name]}
        />
      {:else if field.type === 'password'}
        <PasswordField
          {field}
          bind:value={formData[field.name]}
          error={errors[field.name]}
        />
      {:else if field.type === 'link'}
        <LinkField {field} queryParams={linkQueryParams} />
      {:else if field.type === 'boolean'}
        <BooleanField
          {field}
          bind:value={formData[field.name]}
          error={errors[field.name]}
        />
      {:else}
        <!-- Unsupported field type -->
        <div class="bg-muted border-border rounded border p-4">
          <p class="text-muted-foreground text-sm">
            Field type "{field.type}" is not yet supported.
          </p>
        </div>
      {/if}
    {/if}
  {/each}

  <div class="mt-6 flex justify-end gap-2">
    <Button variant="outline" type="button" onclick={onCancel}>Cancel</Button>
    <Button type="submit" disabled={isSubmitting}>
      {isSubmitting ? submittingLabel : submitLabel}
    </Button>
  </div>
</form>
