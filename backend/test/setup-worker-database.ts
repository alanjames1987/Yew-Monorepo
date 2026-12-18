import { workerDatabaseName } from './worker-databases';

// Runs after setup.ts (which loads .env.test), before any test module loads
// the app's config. See worker-databases.ts.
process.env.POSTGRES_DB = workerDatabaseName(
  process.env.POSTGRES_DB as string,
  process.env.JEST_WORKER_ID || 1,
);
