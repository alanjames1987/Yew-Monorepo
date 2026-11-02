import { Client } from '@opensearch-project/opensearch';

// Mirrors TypeORM's MigrationInterface (up(queryRunner)/down(queryRunner))
// as closely as the two systems' capabilities allow - see
// src/config/typeorm.config.ts and src/migrations/pg/ for the Postgres side
// this is deliberately shaped after.
//
// One real asymmetry, unlike SQL DDL: an OpenSearch mapping change on
// a live, populated index isn't reversible in place - you can't "un-map"
// a field once documents exist against it. By convention, any migration
// that changes a mapping should create a new physical index and swap an
// alias rather than mutate an existing index, and its down() should
// re-point the alias back to the previous index (kept, not deleted) -
// not attempt to literally undo the mapping. See the first migration
// (create-user-integration-content-mapping) for a worked example.
export interface OpenSearchMigrationInterface {
  // A human-readable name, used only for logging - the migration's
  // identity for ledger/ordering purposes comes from its filename
  // (timestamp prefix), exactly like TypeORM's own migration class name
  // + generated timestamp.
  name: string;

  up(client: Client): Promise<void>;
  down(client: Client): Promise<void>;
}
