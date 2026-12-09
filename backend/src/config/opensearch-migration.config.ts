// CRITICAL: Load .env file BEFORE any other imports - mirrors
// typeorm.config.ts exactly, for the same reason: secrets.ts must be able
// to read from process.env when it's imported below.
import * as dotenv from 'dotenv';

dotenv.config();

import { Client } from '@opensearch-project/opensearch';
import { join } from 'path';

import {
  OPENSEARCH_HOST,
  OPENSEARCH_PORT,
  OPENSEARCH_USERNAME,
  OPENSEARCH_PASSWORD,
} from '../common/config/secrets';

/**
 * OpenSearch migration configuration - the OpenSearch-side counterpart to
 * typeorm.config.ts. Deliberately not wired through Nest's DI container
 * (no OpenSearchModule import here), same reason typeorm.config.ts
 * builds its own DataSource instead of reusing TypeOrmModule: migrations
 * have to be runnable standalone, from the CLI, before the app's module
 * graph exists.
 *
 * There's no DataSource equivalent for OpenSearch, so this is just
 * the plain client construction (same as opensearch.module.ts) plus
 * the two settings that mirror typeorm.config.ts's `migrations` glob and
 * `migrationsTableName`.
 */
const opensearchPort = OPENSEARCH_PORT || '9200';
const opensearchProtocol = opensearchPort === '443' ? 'https' : 'http';

export const opensearchMigrationClient = new Client({
  node: `${opensearchProtocol}://${OPENSEARCH_HOST || 'localhost'}:${opensearchPort}`,
  ...(OPENSEARCH_USERNAME && OPENSEARCH_PASSWORD
    ? {
        auth: {
          username: OPENSEARCH_USERNAME,
          password: OPENSEARCH_PASSWORD,
        },
      }
    : {}),
});

// Directory holding one file per migration, timestamp-prefixed - mirrors
// typeorm.config.ts's `migrations: [join(__dirname, '../migrations/pg/*{.ts,.js}')]`.
export const OPENSEARCH_MIGRATIONS_DIR = join(
  __dirname,
  '../migrations/opensearch',
);

// The ledger index - OpenSearch's counterpart to TypeORM's
// `migrationsTableName` ('migrations'). Applied-migration state lives
// inside the system being migrated, same principle as the Postgres side.
// Configurable so parallel e2e workers each keep their own ledger next to
// their own index prefix (test/worker-databases.ts).
export const OPENSEARCH_MIGRATIONS_INDEX =
  process.env.OPENSEARCH_MIGRATIONS_INDEX || 'opensearch_migrations';
