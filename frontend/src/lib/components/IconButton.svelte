<script lang="ts">
  import { Button, type ButtonProps } from '$lib/components/ui/button';
  import * as Tooltip from '$lib/components/ui/tooltip';

  // The one look for any action that takes you somewhere else: another page,
  // a modal, a confirm dialog, or an OAuth redirect. Icon only, on a solid
  // background (default, or destructive for anything that deletes or
  // revokes), with the label in a tooltip and as the accessible name. In-place
  // controls (rename, filters, pagination) and the buttons inside a dialog
  // keep their own styles.
  let {
    label,
    tooltip,
    variant = 'default',
    children,
    ...restProps
  }: ButtonProps & {
    // Accessible name, and the tooltip text unless `tooltip` is given.
    label: string;
    // Longer tooltip text, for actions that need explaining.
    tooltip?: string;
  } = $props();
</script>

<Tooltip.Provider>
  <Tooltip.Root>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          {...restProps}
          {variant}
          size="icon"
          aria-label={label}
        >
          {@render children?.()}
        </Button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content class="max-w-xs">{tooltip ?? label}</Tooltip.Content>
  </Tooltip.Root>
</Tooltip.Provider>
