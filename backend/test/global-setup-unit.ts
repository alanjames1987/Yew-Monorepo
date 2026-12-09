import { createWorkerDatabases } from './worker-databases';

// Empty database per worker: the entity specs build their own schema.
export default async function globalSetup(globalConfig: {
  maxWorkers: number;
}): Promise<void> {
  await createWorkerDatabases({
    maxWorkers: globalConfig.maxWorkers,
    migrated: false,
  });
}
