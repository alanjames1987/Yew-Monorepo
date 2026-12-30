import './app.css';

import App from './App.svelte';
import { followActiveOrganization } from '$lib/active-organization';

import { mount } from 'svelte';

// Before the router starts, so it only ever sees addresses that name the
// organization this tab is in (Trello ejNdM3Ei)
followActiveOrganization();

mount(App, {
  target: document.getElementById('app')!,
});

// Lets Chrome install Canknowpy as an app; see public/sw.js
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(console.error);
  });
}
