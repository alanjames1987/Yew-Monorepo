import { MigrationInterface, QueryRunner } from 'typeorm';

// This migration is now a no-op. Both tables it originally created -
// embedding_config and user_integration_embedding_config, plus all of
// their columns/indexes/FKs - are already part of the current entities,
// so InitialSchema1700000000000 (generated from those entities, with
// app.module.ts's SnakeNamingStrategy applied) already creates all of it
// under its own constraint/index names. This file's CREATE ... IF NOT
// EXISTS statements were technically harmless to run (they'd no-op on the
// tables and add a handful of functionally-duplicate indexes alongside
// InitialSchema's), but that's still pure churn on a fresh install. Kept
// as a file (rather than deleted) so its timestamp/name stays in the
// applied-migrations history for anyone who already ran an earlier
// version of it against a real database.
export class CreateEmbeddingConfig1770500000000 implements MigrationInterface {
  public async up(_queryRunner: QueryRunner): Promise<void> {}

  public async down(_queryRunner: QueryRunner): Promise<void> {}
}
