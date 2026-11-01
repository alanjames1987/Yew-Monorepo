import { readdirSync } from 'fs';
import { join } from 'path';
import { Client } from '@elastic/elasticsearch';

import { EsMigrationInterface } from './es-migration.interface';
import {
  ES_MIGRATIONS_DIR,
  ES_MIGRATIONS_INDEX,
} from '../../config/es-migration.config';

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
  migration: EsMigrationInterface;
}

// Dynamic import by resolved path, not require() - matches the same
// pattern IntegrationLoaderService already uses for loading integration
// modules by directory at runtime (require.resolve() for path
// resolution, await import() to actually load).
async function loadMigrationModule(
  filePath: string,
): Promise<EsMigrationInterface> {
  const module = await import(require.resolve(filePath));
  return module.default;
}

async function loadMigrationFiles(): Promise<LoadedMigration[]> {
  const files = readdirSync(ES_MIGRATIONS_DIR).filter(isMigrationFile).sort();

  const loaded: LoadedMigration[] = [];
  for (const file of files) {
    const migration = await loadMigrationModule(join(ES_MIGRATIONS_DIR, file));
    loaded.push({ name: migration.name, migration });
  }
  return loaded;
}

async function ensureLedgerIndex(client: Client): Promise<void> {
  const exists = await client.indices.exists({ index: ES_MIGRATIONS_INDEX });
  if (exists) {
    return;
  }

  await client.indices.create({
    index: ES_MIGRATIONS_INDEX,
    mappings: {
      properties: {
        name: { type: 'keyword' },
        appliedAt: { type: 'date' },
      },
    },
  });
}

async function getAppliedNames(client: Client): Promise<Set<string>> {
  const response = await client.search({
    index: ES_MIGRATIONS_INDEX,
    size: 1000,
    query: { match_all: {} },
  });

  return new Set(
    response.hits.hits.map((hit) => (hit._source as { name: string }).name),
  );
}

/**
 * Runs every migration's up() on every boot, in filename order - not
 * just the ones missing from the ledger. The ledger only gates whether a
 * *new* entry gets written (first-applied history, used by
 * revertLastEsMigration), not whether up() itself runs - every
 * migration's up() is required to be idempotent (check real cluster
 * state before creating/mutating anything, same as TypeORM migrations
 * being safe to re-run via this same contract) specifically so this is
 * safe.
 *
 * This is deliberate, not an oversight: the 2026-10-30 incident
 * (plans/elasticsearch-relevance-tuning.md) happened because this
 * cluster is shared across environments (dev/prod both point at the
 * same Elasticsearch) but the ledger is one global index with no
 * per-environment awareness - whichever environment's backend booted
 * first recorded the migration as applied, and every other environment
 * sharing that cluster silently skipped ever creating its own
 * index/alias. Gating on "is this migration's real target state already
 * correct" instead of "is this name already in the ledger" means a
 * second environment sharing the cluster still gets its own
 * index/mapping/alias verified and created on its own first boot,
 * instead of inheriting a different environment's ledger entry.
 */
export async function runPendingEsMigrations(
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
        index: ES_MIGRATIONS_INDEX,
        document: { name, appliedAt: new Date().toISOString() },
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
 * see EsMigrationInterface.
 */
export async function revertLastEsMigration(
  client: Client,
): Promise<string | null> {
  await ensureLedgerIndex(client);

  const response = await client.search({
    index: ES_MIGRATIONS_INDEX,
    size: 1,
    sort: [{ appliedAt: 'desc' }],
    query: { match_all: {} },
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
      `Cannot revert migration "${name}": its file no longer exists in ${ES_MIGRATIONS_DIR}`,
    );
  }

  await found.migration.down(client);
  await client.delete({
    index: ES_MIGRATIONS_INDEX,
    id: lastHit._id as string,
    refresh: true,
  });

  return name;
}

export async function showEsMigrationStatus(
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
