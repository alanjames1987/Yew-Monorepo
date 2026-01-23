import { writable, get } from 'svelte/store';
import { config } from '$lib/config';

interface User {
  id: string;
  email: string;
  name: string;
}

interface AuthState {
  isAuthenticated: boolean;
  user: User | null;
  isChecking: boolean;
  lastChecked: number | null;
}

// Cache TTL: 30 seconds
const AUTH_CACHE_TTL = 30000;

// Create the store
function createAuthStore() {
  const { subscribe, set, update } = writable<AuthState>({
    isAuthenticated: false,
    user: null,
    isChecking: false,
    lastChecked: null,
  });

  return {
    subscribe,

    // Check authentication status by calling /v1/user-session/me (Redis-backed, fast)
    checkAuth: async (): Promise<boolean> => {
      const now = Date.now();
      const state = get({ subscribe });

      // If we checked recently and user is authenticated, skip the API call
      if (
        state.lastChecked &&
        state.isAuthenticated &&
        now - state.lastChecked < AUTH_CACHE_TTL
      ) {
        return true;
      }

      try {
        update((state) => ({ ...state, isChecking: true }));

        const response = await fetch(
          config.BACKEND_URL + '/v1/user-session/me',
          {
            method: 'GET',
            credentials: 'include',
          },
        );

        if (response.ok) {
          const data = await response.json();
          set({
            isAuthenticated: true,
            user: data.result,
            isChecking: false,
            lastChecked: now,
          });
          return true;
        } else {
          set({
            isAuthenticated: false,
            user: null,
            isChecking: false,
            lastChecked: null,
          });
          return false;
        }
      } catch (error) {
        set({
          isAuthenticated: false,
          user: null,
          isChecking: false,
          lastChecked: null,
        });
        return false;
      }
    },

    // Mark user as authenticated after login
    setAuthenticated: (user: User) => {
      set({
        isAuthenticated: true,
        user,
        isChecking: false,
        lastChecked: Date.now(),
      });
    },

    // Clear authentication state on logout
    clearAuth: () => {
      set({
        isAuthenticated: false,
        user: null,
        isChecking: false,
        lastChecked: null,
      });
    },
  };
}

export const authStore = createAuthStore();
