import { authStore } from '$lib/stores/auth';
import { push } from 'svelte-spa-router';
import { config } from '$lib/config';
import { withActiveOrganization } from '$lib/active-organization';

/**
 * Re-validate the current session by calling /v1/user-session/me
 * Used to distinguish between auth failures and permission errors
 */
async function revalidateSession(): Promise<boolean> {
  try {
    const response = await fetch(config.BACKEND_URL + '/v1/user-session/me', {
      method: 'GET',
      credentials: 'include',
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Authenticated fetch wrapper that intercepts 401/403 responses
 *
 * On 401/403:
 * - Re-validates session with /v1/user-session/me
 * - If session invalid: clears auth and redirects to login
 * - If session valid: passes error to caller (it's a permissions issue)
 *
 * @param url - The URL to fetch
 * @param options - Fetch options
 * @returns Response object
 */
export async function authenticatedFetch(
  url: string,
  options: RequestInit = {},
): Promise<Response> {
  // Ensure credentials are included
  const fetchOptions: RequestInit = {
    ...options,
    credentials: 'include',
  };

  // Every call runs in the organization this tab is in (Trello ejNdM3Ei)
  const response = await fetch(withActiveOrganization(url), fetchOptions);

  // Intercept 401/403 responses
  if (response.status === 401 || response.status === 403) {
    // Re-validate session to determine if this is an auth issue
    const sessionValid = await revalidateSession();

    if (!sessionValid) {
      // Session expired/invalid - clear auth and redirect
      authStore.clearAuth();
      push('/login');
    }
    // If sessionValid is true, it's a permissions issue, not auth
    // Let the calling code handle the 403
  }

  return response;
}
