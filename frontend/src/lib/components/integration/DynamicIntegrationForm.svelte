<script lang="ts">
  import { Button } from '$lib/components/ui/button';
  import TextField from './TextField.svelte';
  import EmailField from './EmailField.svelte';
  import UrlField from './UrlField.svelte';
  import PasswordField from './PasswordField.svelte';
  import NumberField from './NumberField.svelte';
  import LinkField from './LinkField.svelte';
  import BooleanField from './BooleanField.svelte';
  import type {
    IntegrationFormData,
    IntegrationFormField,
  } from '$lib/integration-form';

  interface Props {
    controlFlow: IntegrationFormField[];
    onSubmit: (formData: IntegrationFormData) => void;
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
    // Saved values to prefill (reconfigure flow, kK9f4XWp) - the API's
    // `credentials` minus its redacted keys.
    initialValues?: Record<string, unknown>;
    // Redacted fields (password / "redacted": true) that hold a saved value.
    // Never prefilled; shown as "saved - leave blank to keep".
    redactedFields?: string[];
  }

  let {
    controlFlow,
    onSubmit,
    onCancel,
    submitLabel = 'Add Integration',
    submittingLabel = 'Adding...',
    linkQueryParams,
    requireFields = true,
    initialValues = {},
    redactedFields = [],
  }: Props = $props();

  function initialBoolean(field: IntegrationFormField): boolean {
    const saved = initialValues[field.name];
    if (typeof saved === 'boolean') return saved;
    if (saved === 'true') return true;
    if (saved === 'false') return false;
    return field.default === true || field.default === 'true';
  }

  function initialText(field: IntegrationFormField): string {
    const saved = initialValues[field.name];
    return saved === undefined || saved === null ? '' : String(saved);
  }

  // Redacted fields with a saved value get a placeholder saying so, since
  // the value itself is never sent to the browser.
  function displayField(field: IntegrationFormField): IntegrationFormField {
    if (!redactedFields.includes(field.name)) return field;
    return {
      ...field,
      placeholder: 'Saved - leave blank to keep the current value',
    };
  }

  // Checkboxes and text inputs bind to different types, so their values are
  // kept apart and merged on submit. Display-only fields like 'link' have none.
  function initialTextValues(): Record<string, string> {
    const data: Record<string, string> = {};
    for (const field of controlFlow) {
      if (field.type !== 'link' && field.type !== 'boolean') {
        data[field.name] = initialText(field);
      }
    }
    return data;
  }

  function initialBooleanValues(): Record<string, boolean> {
    const data: Record<string, boolean> = {};
    for (const field of controlFlow) {
      if (field.type === 'boolean') {
        data[field.name] = initialBoolean(field);
      }
    }
    return data;
  }

  // State
  let textValues = $state<Record<string, string>>(initialTextValues());
  let booleanValues = $state<Record<string, boolean>>(initialBooleanValues());
  let errors = $state<Record<string, string>>({});
  let isSubmitting = $state(false);

  // Helper functions
  function shouldShowField(field: IntegrationFormField): boolean {
    // For Phase 1, always show all fields
    // Phase 2 will implement conditional logic
    return true;
  }

  function validateField(
    field: IntegrationFormField,
    value: string | undefined,
  ): string | null {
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
      if (!shouldShowField(field)) continue;

      const error = validateField(field, textValues[field.name]);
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
    const formData: IntegrationFormData = { ...textValues, ...booleanValues };
    onSubmit(formData);
  }
</script>

<form onsubmit={handleSubmit} class="space-y-4">
  {#each controlFlow as field}
    {#if shouldShowField(field)}
      {#if field.type === 'text'}
        <TextField
          field={displayField(field)}
          bind:value={textValues[field.name]}
          error={errors[field.name]}
        />
      {:else if field.type === 'email'}
        <EmailField
          {field}
          bind:value={textValues[field.name]}
          error={errors[field.name]}
        />
      {:else if field.type === 'url'}
        <UrlField
          {field}
          bind:value={textValues[field.name]}
          error={errors[field.name]}
        />
      {:else if field.type === 'number'}
        <NumberField
          field={displayField(field)}
          bind:value={textValues[field.name]}
          error={errors[field.name]}
        />
      {:else if field.type === 'password'}
        <PasswordField
          field={displayField(field)}
          bind:value={textValues[field.name]}
          error={errors[field.name]}
        />
      {:else if field.type === 'link'}
        <LinkField
          field={{ ...field, url: field.url ?? '' }}
          queryParams={linkQueryParams}
        />
      {:else if field.type === 'boolean'}
        <BooleanField
          {field}
          bind:value={booleanValues[field.name]}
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
