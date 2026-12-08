import './app.css';

import App from './App.svelte';

import { mount } from 'svelte';

mount(App, {
  target: document.getElementById('app')!,
});

// Lets Chrome install Yew Search as an app; see public/sw.js
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(console.error);
  });
}
