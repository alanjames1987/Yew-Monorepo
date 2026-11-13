<script lang="ts">
  interface Props {
    field: {
      name: string;
      label: string;
      url: string;
      helpText?: string;
      buttonText?: string;
      openInNewTab?: boolean;
    };
  }

  let { field }: Props = $props();

  const target = field.openInNewTab !== false ? '_blank' : '_self';
  const rel = field.openInNewTab !== false ? 'noopener noreferrer' : undefined;
</script>

<div class="space-y-2">
  <label class="text-sm font-medium">
    {field.label}
  </label>

  <div class="flex justify-center">
    <a
      href={field.url}
      {target}
      {rel}
      class="ring-offset-background focus-visible:ring-ring bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-10 items-center justify-center rounded-md px-4 py-2 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
    >
      {field.buttonText || 'Click here to authorize'}
    </a>
  </div>

  {#if field.helpText}
    <p class="text-muted-foreground text-xs">{field.helpText}</p>
  {/if}
</div>
