import { startFakeLlmServer } from './fake-llm-server';

// Starts the fake OpenAI-compatible server once for the whole run, on a
// fixed port, so the config create tests can point each config's baseUrl at
// it. The backend (a separate process) reaches it on localhost:8091 when it
// validates a new config. Returning a function makes Playwright tear it down
// at the end of the run.
export default async function globalSetup() {
  const server = await startFakeLlmServer(8091);
  return async () => {
    await server.close();
  };
}
