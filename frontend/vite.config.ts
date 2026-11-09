import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import path from 'path';

export default defineConfig({
  plugins: [svelte()],
  // Vite's build.sourcemap defaults to false - the production build
  // shipped zero sourcemaps, so browser stack traces/devtools only ever
  // showed minified output. Trello card z9azgHnq.
  build: {
    sourcemap: true,
  },
  resolve: {
    alias: {
      $lib: path.resolve('./src/lib'),
    },
  },
  server: {
    allowedHosts: ['app-dev.yewsearch.com', 'localhost'],
    proxy: {
      '/api': {
        target: 'https://api.yewsearch.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
});
