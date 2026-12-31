import { writable } from 'svelte/store';

export type Theme = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'canknowpy-theme-preference';

// Get initial theme from localStorage or default to 'system'
function getInitialTheme(): Theme {
  if (typeof window === 'undefined') return 'system';

  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === 'light' || saved === 'dark' || saved === 'system') {
    return saved;
  }
  return 'system';
}

// Resolve 'system' to actual theme based on media query
function resolveSystemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';

  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

// Get the effective theme (resolve 'system' to 'light' or 'dark')
function getEffectiveTheme(theme: Theme): 'light' | 'dark' {
  return theme === 'system' ? resolveSystemTheme() : theme;
}

// Apply theme to document
function applyTheme(theme: 'light' | 'dark') {
  if (typeof window === 'undefined') return;

  document.documentElement.className = theme;
  document.documentElement.style.colorScheme = theme;
}

// Create the store
function createThemeStore() {
  const { subscribe, set, update } = writable<Theme>(getInitialTheme());

  // Listen to system preference changes
  let mediaQueryListener: ((e: MediaQueryListEvent) => void) | null = null;

  return {
    subscribe,

    // Set theme and persist to localStorage
    setTheme: (theme: Theme) => {
      set(theme);

      if (typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, theme);
      }

      const effectiveTheme = getEffectiveTheme(theme);
      applyTheme(effectiveTheme);

      // Clean up old listener
      if (mediaQueryListener && typeof window !== 'undefined') {
        const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
        mediaQuery.removeEventListener('change', mediaQueryListener);
        mediaQueryListener = null;
      }

      // Set up new listener if theme is 'system'
      if (theme === 'system' && typeof window !== 'undefined') {
        const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
        mediaQueryListener = (e: MediaQueryListEvent) => {
          applyTheme(e.matches ? 'dark' : 'light');
        };
        mediaQuery.addEventListener('change', mediaQueryListener);
      }
    },

    // Initialize theme (call on app startup)
    initialize: () => {
      const initialTheme = getInitialTheme();
      const effectiveTheme = getEffectiveTheme(initialTheme);
      applyTheme(effectiveTheme);

      // Set up system preference listener if needed
      if (initialTheme === 'system' && typeof window !== 'undefined') {
        const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
        mediaQueryListener = (e: MediaQueryListEvent) => {
          applyTheme(e.matches ? 'dark' : 'light');
        };
        mediaQuery.addEventListener('change', mediaQueryListener);
      }
    },
  };
}

export const themeStore = createThemeStore();
