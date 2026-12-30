import { toast } from 'svelte-sonner';

import { readAll } from '$lib/resource';
import { activeOrganizationId } from '$lib/active-organization';

// The organizations the signed-in person belongs to, for pages that make or
// list configs. A config belongs to one organization.
//
// Every page now runs in one organization (Trello ejNdM3Ei): UserOrganizations
// holds only the one this tab is in, so a config page shows no organization
// picker or names, and a new config goes in that organization.

export interface Organization {
  id: string;
  name: string;
  isDefault: boolean;
}

// Default first, then by name - the order every organization picker uses.
export async function loadOrganizations(): Promise<Organization[]> {
  return (await readAll<Organization>('organization')).sort(
    (a, b) =>
      Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name),
  );
}

export class UserOrganizations {
  list = $state<Organization[]>([]);
  isLoaded = $state(false);
  // Creating a config needs an organization, so a failed load blocks it
  hasFailed = $state(false);

  /** Only then is there anything to pick or tell apart. */
  get isMultiple(): boolean {
    return this.list.length > 1;
  }

  /** The default organization, else the first. */
  get defaultId(): string {
    return (this.list.find((o) => o.isDefault) ?? this.list[0])?.id ?? '';
  }

  /**
   * Load them. With `quiet`, a failure only means no organization names are
   * shown; otherwise it's reported, since creating is blocked by it.
   */
  async load({ quiet = false }: { quiet?: boolean } = {}): Promise<void> {
    try {
      const active = activeOrganizationId();
      this.list = (await loadOrganizations()).filter((o) => o.id === active);
    } catch (error) {
      console.error('Failed to load organizations:', error);
      this.hasFailed = true;
      if (!quiet) {
        toast.error('Error', {
          description: 'Failed to load organizations.',
        });
      }
    } finally {
      this.isLoaded = true;
    }
  }

  /**
   * The organization's name, only when there's more than one to tell
   * apart.
   */
  nameOf(organizationId: string | null | undefined): string | null {
    if (!this.isMultiple || !organizationId) {
      return null;
    }
    return this.list.find((o) => o.id === organizationId)?.name ?? null;
  }

  /** `label (Organization)` with more than one organization, else `label`. */
  label(label: string, organizationId: string | null | undefined): string {
    const name = this.nameOf(organizationId);
    return name ? `${label} (${name})` : label;
  }

  /**
   * The organization a new config goes in: the one picked, or with only
   * one organization, that one. '' when there's none to use.
   */
  forCreate(picked: string): string {
    if (picked && this.list.some((o) => o.id === picked)) {
      return picked;
    }
    return this.isMultiple ? '' : this.defaultId;
  }

  /** Why forCreate gave no organization. */
  get cannotCreateReason(): string {
    if (this.hasFailed) {
      return 'Organizations failed to load. Reload the page to try again.';
    }
    if (!this.isLoaded) {
      return 'Organizations are still loading. Try again in a moment.';
    }
    return this.list.length === 0
      ? "You aren't in an organization."
      : 'Choose an organization.';
  }
}
