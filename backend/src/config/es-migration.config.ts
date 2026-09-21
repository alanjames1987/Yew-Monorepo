// CRITICAL: Load .env file BEFORE any other imports - mirrors
// typeorm.config.ts exactly, for the same reason: secrets.ts must be able
// to read from process.env when it's imported below.
import * as dotenv from 'dotenv';

dotenv.config();

import { Client } from '@elastic/elasticsearch';
import { join } from 'path';

import {
  ELASTICSEARCH_HOST,
  ELASTICSEARCH_PORT,
  ELASTICSEARCH_USERNAME,
  ELASTICSEARCH_PASSWORD,
} from '../common/config/secrets';

/**
 * Elasticsearch migration configuration - the ES-side counterpart to
 * typeorm.config.ts. Deliberately not wired through Nest's DI container
 * (no ElasticsearchModule import here), same reason typeorm.config.ts
 * builds its own DataSource instead of reusing TypeOrmModule: migrations
 * have to be runnable standalone, from the CLI, before the app's module
 * graph exists.
 *
 * There's no DataSource equivalent for Elasticsearch, so this is just
 * the plain client construction (same as elasticsearch.module.ts) plus
 * the two settings that mirror typeorm.config.ts's `migrations` glob and
 * `migrationsTableName`.
 */
const esPort = ELASTICSEARCH_PORT || '9200';
const esProtocol = esPort === '443' ? 'https' : 'http';

export const esMigrationClient = new Client({
  node: `${esProtocol}://${ELASTICSEARCH_HOST || 'localhost'}:${esPort}`,
  ...(ELASTICSEARCH_USERNAME && ELASTICSEARCH_PASSWORD
    ? {
        auth: {
          username: ELASTICSEARCH_USERNAME,
          password: ELASTICSEARCH_PASSWORD,
        },
      }
    : {}),
});

// Directory holding one file per migration, timestamp-prefixed - mirrors
// typeorm.config.ts's `migrations: [join(__dirname, '../migrations/pg/*{.ts,.js}')]`.
export const ES_MIGRATIONS_DIR = join(__dirname, '../migrations/es');

// The ledger index - ES's counterpart to TypeORM's `migrationsTableName`
// ('migrations'). Applied-migration state lives inside the system being
// migrated, same principle as the Postgres side.
export const ES_MIGRATIONS_INDEX = 'es_migrations';
