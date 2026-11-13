import { defineConfig, devices } from '@playwright/test';

// Frontend end-to-end tests. These drive the built app in a real browser so
// that data-structure / API-shape changes that break the UI are caught
// automatically (see Trello ioOIGM1v). Tests live in ./test.
//
// The suite runs against the production build served by `vite preview`
// (not the dev server), so it exercises what actually ships. The webServer
// below builds + serves it; Playwright waits for the port before running.
const PORT = 4173;

export default defineConfig({
  testDir: './test',
  // Serial: every test mutates the same Postgres (truncate + seed), so
  // running spec files in parallel would race the shared DB - same reason
  // the backend e2e runs --runInBand.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  // Starts the fake OpenAI-compatible LLM server the config create tests
  // validate against.
  globalSetup: './test/support/global-setup.ts',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: `pnpm run build && pnpm exec vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
  },
});
