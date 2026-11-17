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
    // Extra query params appended to the link URL (e.g. the user-supplied
    // integration name threaded through the OAuth authorize flow).
    queryParams?: Record<string, string>;
  }

  let { field, queryParams }: Props = $props();

  const target = field.openInNewTab !== false ? '_blank' : '_self';
  const rel = field.openInNewTab !== false ? 'noopener noreferrer' : undefined;

  const labelId = $derived(`${field.name}-label`);

  const href = $derived.by(() => {
    const entries = Object.entries(queryParams ?? {}).filter(
      ([, v]) => v !== undefined && v !== null && v !== '',
    );
    if (entries.length === 0) return field.url;
    const sep = field.url.includes('?') ? '&' : '?';
    const qs = entries
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');
    return `${field.url}${sep}${qs}`;
  });
</script>

<div class="space-y-2">
  <span id={labelId} class="text-sm font-medium">
    {field.label}
  </span>

  <div class="flex justify-center">
    <a
      {href}
      {target}
      {rel}
      aria-describedby={labelId}
      class="ring-offset-background focus-visible:ring-ring bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-10 items-center justify-center rounded-md px-4 py-2 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
    >
      {field.buttonText || 'Click here to authorize'}
    </a>
  </div>

  {#if field.helpText}
    <p class="text-muted-foreground text-xs">{field.helpText}</p>
  {/if}
</div>
