import { readdirSync } from 'fs';
import { join } from 'path';
import { Client } from '@opensearch-project/opensearch';

import { OpenSearchMigrationInterface } from './opensearch-migration.interface';
import {
  OPENSEARCH_MIGRATIONS_DIR,
  OPENSEARCH_MIGRATIONS_INDEX,
} from '../../config/opensearch-migration.config';

// Timestamp-prefixed filenames sort lexicographically = chronologically,
// same ordering guarantee TypeORM relies on for its own migration files.
// Excludes .d.ts explicitly - it also ends in ".ts", so without this a
// compiled build's declaration file (not valid to require()/import() as
// code) would match too, and being lexicographically before ".js" (per
// "d" < "j"), would be loaded first and crash immediately. Only bites in
// the compiled dist/ path, not ts-node - confirmed by reproducing it via
// a real `npm run build` locally after this exact bug crashed the
// production migration job (exit 57, "Unexpected token 'const'").
const MIGRATION_FILE_PATTERN = /^\d+-.+\.(ts|js)$/;

function isMigrationFile(file: string): boolean {
  return MIGRATION_FILE_PATTERN.test(file) && !file.endsWith('.d.ts');
}

interface LoadedMigration {
  name: string;
  migration: OpenSearchMigrationInterface;
}

// Dynamic import by resolved path, not require() - matches the same
// pattern IntegrationLoaderService already uses for loading integration
// modules by directory at runtime (require.resolve() for path
// resolution, await import() to actually load).
async function loadMigrationModule(
  filePath: string,
): Promise<OpenSearchMigrationInterface> {
  const module = await import(require.resolve(filePath));
  return module.default;
}

async function loadMigrationFiles(): Promise<LoadedMigration[]> {
  const files = readdirSync(OPENSEARCH_MIGRATIONS_DIR)
    .filter(isMigrationFile)
    .sort();

  const loaded: LoadedMigration[] = [];
  for (const file of files) {
    const migration = await loadMigrationModule(
      join(OPENSEARCH_MIGRATIONS_DIR, file),
    );
    loaded.push({ name: migration.name, migration });
  }
  return loaded;
}

// The OpenSearch client wraps every response in {body, statusCode,
// headers} - unlike the ES 8.x client this replaced, which returned the
// body directly. indices.exists()/existsAlias() resolve to that envelope
// with a boolean body, not a bare boolean - every call site here and in
// the mapping migration itself needs `.body` to read the actual value.
async function ensureLedgerIndex(client: Client): Promise<void> {
  const { body: exists } = await client.indices.exists({
    index: OPENSEARCH_MIGRATIONS_INDEX,
  });
  if (exists) {
    return;
  }

  await client.indices.create({
    index: OPENSEARCH_MIGRATIONS_INDEX,
    body: {
      mappings: {
        properties: {
          name: { type: 'keyword' },
          appliedAt: { type: 'date' },
        },
      },
    },
  });
}

async function getAppliedNames(client: Client): Promise<Set<string>> {
  const { body: response } = await client.search({
    index: OPENSEARCH_MIGRATIONS_INDEX,
    size: 1000,
    body: { query: { match_all: {} } },
  });

  return new Set(
    response.hits.hits.map(
      (hit: any) => (hit._source as { name: string }).name,
    ),
  );
}

/**
 * Runs every migration's up() on every boot, in filename order - not
 * just the ones missing from the ledger. The ledger only gates whether a
 * *new* entry gets written (first-applied history, used by
 * revertLastOpenSearchMigration), not whether up() itself runs - every
 * migration's up() is required to be idempotent (check real cluster
 * state before creating/mutating anything, same as TypeORM migrations
 * being safe to re-run via this same contract) specifically so this is
 * safe.
 *
 * This is deliberate, not an oversight: the 2026-10-30 incident (see
 * project memory on the ES migration-ledger incident) happened because
 * this cluster is shared across environments (dev/prod both point at the
 * same cluster) but the ledger is one global index with no
 * per-environment awareness - whichever environment's backend booted
 * first recorded the migration as applied, and every other environment
 * sharing that cluster silently skipped ever creating its own
 * index/alias. Gating on "is this migration's real target state already
 * correct" instead of "is this name already in the ledger" means a
 * second environment sharing the cluster still gets its own
 * index/mapping/alias verified and created on its own first boot,
 * instead of inheriting a different environment's ledger entry.
 */
export async function runPendingOpenSearchMigrations(
  client: Client,
): Promise<string[]> {
  await ensureLedgerIndex(client);

  const applied = await getAppliedNames(client);
  const all = await loadMigrationFiles();

  const appliedNow: string[] = [];
  for (const { name, migration } of all) {
    await migration.up(client);
    if (!applied.has(name)) {
      await client.index({
        index: OPENSEARCH_MIGRATIONS_INDEX,
        body: { name, appliedAt: new Date().toISOString() },
        refresh: true,
      });
      appliedNow.push(name);
    }
  }

  return appliedNow;
}

/**
 * Reverts only the most recently applied migration, mirroring
 * `migration:revert`'s one-step-at-a-time behavior. For a migration that
 * reindexed into a new index behind an alias, down() is expected to
 * re-point the alias back to the previous index (kept, not deleted) -
 * see OpenSearchMigrationInterface.
 */
export async function revertLastOpenSearchMigration(
  client: Client,
): Promise<string | null> {
  await ensureLedgerIndex(client);

  const { body: response } = await client.search({
    index: OPENSEARCH_MIGRATIONS_INDEX,
    size: 1,
    body: {
      sort: [{ appliedAt: 'desc' }],
      query: { match_all: {} },
    },
  });

  const lastHit = response.hits.hits[0];
  if (!lastHit) {
    return null;
  }

  const name = (lastHit._source as { name: string }).name;
  const allMigrations = await loadMigrationFiles();
  const found = allMigrations.find((m) => m.name === name);
  if (!found) {
    throw new Error(
      `Cannot revert migration "${name}": its file no longer exists in ${OPENSEARCH_MIGRATIONS_DIR}`,
    );
  }

  await found.migration.down(client);
  await client.delete({
    index: OPENSEARCH_MIGRATIONS_INDEX,
    id: lastHit._id as string,
    refresh: true,
  });

  return name;
}

export async function showOpenSearchMigrationStatus(
  client: Client,
): Promise<{ name: string; applied: boolean }[]> {
  await ensureLedgerIndex(client);

  const applied = await getAppliedNames(client);
  const all = await loadMigrationFiles();
  return all.map(({ name }) => ({
    name,
    applied: applied.has(name),
  }));
}
