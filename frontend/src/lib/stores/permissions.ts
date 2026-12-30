import { writable } from 'svelte/store';

import { config } from '$lib/config';
import { authStore } from '$lib/stores/auth';
import { withActiveOrganization } from '$lib/active-organization';

// What the signed-in user can do (Trello pdbQfza6), so the app
// can hide what they can't use. Only a convenience: the backend checks
// every request. null until loaded.
export const permissionsStore = writable<string[] | null>(null);

let loadedFor: string | null = null;
let loading: Promise<string[]> | null = null;

async function fetchPermissions(): Promise<string[]> {
  try {
    // The permissions held in the organization this tab is in: switching
    // organization reloads the page, so they're loaded again there
    const response = await fetch(
      withActiveOrganization(`${config.BACKEND_URL}/v1/user/me`),
      {
        credentials: 'include',
      },
    );
    if (!response.ok) {
      return [];
    }
    const permissions: string[] = (await response.json()).permissions ?? [];
    permissionsStore.set(permissions);
    return permissions;
  } catch (error) {
    console.error('Failed to load permissions:', error);
    return [];
  }
}

function load(): Promise<string[]> {
  loading = fetchPermissions();
  return loading;
}

/** The signed-in user's permissions, waiting for them if need be. */
export function loadPermissions(): Promise<string[]> {
  return loading ?? load();
}

// Reload whenever someone different signs in, and forget on sign-out
authStore.subscribe((state) => {
  const userId = state.isAuthenticated ? (state.user?.id ?? 'unknown') : null;
  if (userId === loadedFor) {
    return;
  }
  loadedFor = userId;
  loading = null;
  permissionsStore.set(null);
  if (userId) {
    void load();
  }
});

// Same rule as the backend's grantCovers: `*` covers everything, and a
// `.others` grant covers the plain one
function covers(granted: string, required: string): boolean {
  return (
    granted === '*' ||
    granted === required ||
    (!required.endsWith('.others') && granted === `${required}.others`)
  );
}

/** Whether the permissions include any of the required ones. */
export function canAny(
  permissions: string[] | null,
  required: readonly string[],
): boolean {
  if (!permissions) {
    return false;
  }
  return required.some((r) => permissions.some((p) => covers(p, r)));
}
