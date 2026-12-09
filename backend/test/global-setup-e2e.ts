import { createWorkerDatabases } from './worker-databases';

// A copy of the migrated test database, and freshly migrated OpenSearch
// indexes, per worker.
export default async function globalSetup(globalConfig: {
  maxWorkers: number;
}): Promise<void> {
  await createWorkerDatabases({
    maxWorkers: globalConfig.maxWorkers,
    migrated: true,
  });
}
