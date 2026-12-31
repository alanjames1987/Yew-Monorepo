import { writable } from 'svelte/store';

const STORAGE_KEY = 'canknowpy-sidebar-open';

// Storage access can throw (blocked site data, private windows), and the
// sidebar must still work without it.
function getInitialOpen(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

function createSidebarOpenStore() {
  const { subscribe, set: setStore } = writable<boolean>(getInitialOpen());

  function set(open: boolean) {
    setStore(open);

    try {
      localStorage.setItem(STORAGE_KEY, String(open));
    } catch {
      // Not persisted, but still applied for this page load.
    }
  }

  return { subscribe, set };
}

// Whether the desktop sidebar is expanded. Persisted to localStorage on every
// change, so bind to it directly (bind:open={$sidebarOpenStore}).
export const sidebarOpenStore = createSidebarOpenStore();
