// One Postgres database (and, for e2e, one OpenSearch index prefix) per Jest
// worker, so suites that drop, truncate or clear their data can run in
// parallel without racing each other. Called from the unit and e2e
// globalSetup files; each worker then points itself at its own copy in
// setup-worker-database.ts / setup-worker-opensearch.ts.
//
// Worker n uses `${POSTGRES_DB}_w${n}` and `${OPENSEARCH_INDEX}_w${n}`.
// JEST_WORKER_ID runs from 1 to maxWorkers, and is 1 with --runInBand.
import { execFileSync } from 'child_process';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
import { Client } from 'pg';

export interface WorkerDatabaseOptions {
  maxWorkers: number;
  // e2e: copy the migrated POSTGRES_DB (CREATE DATABASE ... TEMPLATE) and run
  // the OpenSearch migrations under each worker's index prefix. Unit: empty
  // databases, since the entity specs build their own schema.
  migrated: boolean;
}

// Same rule as setup.ts: .env.test locally, the CI environment otherwise.
function loadTestEnv(): void {
  const envTestPath = path.resolve(__dirname, '../.env.test');
  if (fs.existsSync(envTestPath)) {
    dotenv.config({ path: envTestPath, override: true });
  }
}

export function workerDatabaseName(base: string, workerId: string | number) {
  return `${base}_w${workerId}`;
}

export function workerIndexPrefix(base: string, workerId: string | number) {
  return `${base}_w${workerId}`;
}

async function deleteIndices(prefix: string): Promise<void> {
  const { Client: OpenSearchClient } =
    await import('@opensearch-project/opensearch');
  // Same connection rules as src/config/opensearch-migration.config.ts.
  const port = process.env.OPENSEARCH_PORT || '9200';
  const { OPENSEARCH_USERNAME: username, OPENSEARCH_PASSWORD: password } =
    process.env;
  const client = new OpenSearchClient({
    node: `${port === '443' ? 'https' : 'http'}://${process.env.OPENSEARCH_HOST || 'localhost'}:${port}`,
    ...(username && password ? { auth: { username, password } } : {}),
  });
  await client.indices.delete({
    index: `${prefix}*`,
    ignore_unavailable: true,
  });
}

// The OpenSearch migrations read OPENSEARCH_INDEX when their modules load, so
// each prefix runs in its own process, the same way `migration-opensearch:run`
// does.
function runOpenSearchMigrations(prefix: string): void {
  execFileSync(
    process.execPath,
    [
      require.resolve('ts-node/dist/bin.js'),
      '-r',
      'tsconfig-paths/register',
      path.resolve(__dirname, '../src/migrations/opensearch/cli.ts'),
      'run',
    ],
    {
      cwd: path.resolve(__dirname, '..'),
      stdio: 'pipe',
      env: {
        ...process.env,
        OPENSEARCH_INDEX: prefix,
        OPENSEARCH_MIGRATIONS_INDEX: `${prefix}_migrations`,
      },
    },
  );
}

export async function createWorkerDatabases({
  maxWorkers,
  migrated,
}: WorkerDatabaseOptions): Promise<void> {
  loadTestEnv();

  const base = process.env.POSTGRES_DB;
  if (!base) {
    throw new Error('POSTGRES_DB is not set, so there is no test database');
  }
  // Never copy or create next to a real database by mistake.
  if (!/test/i.test(base)) {
    throw new Error(
      `POSTGRES_DB is "${base}". Refusing to create worker databases next to a database without "test" in its name.`,
    );
  }

  const client = new Client({
    host: process.env.POSTGRES_URL || 'localhost',
    port: Number(process.env.POSTGRES_PORT),
    user: process.env.POSTGRES_USERNAME,
    password: process.env.POSTGRES_PASSWORD,
    database: 'postgres',
  });
  await client.connect();

  try {
    for (let workerId = 1; workerId <= maxWorkers; workerId++) {
      const database = workerDatabaseName(base, workerId);
      await client.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
      await client.query(
        migrated
          ? `CREATE DATABASE "${database}" TEMPLATE "${base}"`
          : `CREATE DATABASE "${database}"`,
      );

      if (migrated) {
        const prefix = workerIndexPrefix(
          process.env.OPENSEARCH_INDEX || 'user_integration_content',
          workerId,
        );
        await deleteIndices(prefix);
        runOpenSearchMigrations(prefix);
      }
    }
  } finally {
    await client.end();
  }
}
