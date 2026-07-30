import { MigrationInterface, QueryRunner } from 'typeorm';

// Adds embedding_config (a user's instance of one embedding provider -
// provider/model/credentials/config as near-raw jsonb, dimension
// auto-discovered rather than user-supplied) and
// user_integration_embedding_config (the many-to-many attachment table
// that's the actual vector-search selection mechanism - attaching a
// config to an integration is what makes the indexer generate embeddings
// for that integration's content against it). See
// plans/advanced-search-vector-embeddings.md "Data model" for the full
// reasoning.
//
// Every statement below uses IF NOT EXISTS / IF EXISTS, deliberately -
// this migration (and every migration in this project) must be safe to
// run any number of times, including against a database where the
// schema change was already applied by hand and never recorded in
// TypeORM's own migrations table. See AUTO_MIGRATION in
// backend/src/common/config/secrets.ts, which runs pending migrations on
// every homelab startup - a migration that errors on "already exists"
// would block the app from ever starting again.
export class CreateEmbeddingConfig1770500000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "embedding_config" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "provider" varchar(100) NOT NULL,
        "credentials" jsonb NOT NULL DEFAULT '{}',
        "config" jsonb NOT NULL DEFAULT '{}',
        "dimension" int,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_embedding_config" PRIMARY KEY ("id")
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_embedding_config_user_id"
      ON "embedding_config" ("user_id");
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "user_integration_embedding_config" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_integration_id" uuid NOT NULL,
        "embedding_config_id" uuid NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_user_integration_embedding_config" PRIMARY KEY ("id"),
        CONSTRAINT "FK_uiec_user_integration" FOREIGN KEY ("user_integration_id")
          REFERENCES "user_integration" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_uiec_embedding_config" FOREIGN KEY ("embedding_config_id")
          REFERENCES "embedding_config" ("id") ON DELETE CASCADE
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_uiec_user_integration_id"
      ON "user_integration_embedding_config" ("user_integration_id");
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_uiec_embedding_config_id"
      ON "user_integration_embedding_config" ("embedding_config_id");
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_uiec_user_integration_embedding_config"
      ON "user_integration_embedding_config" ("user_integration_id", "embedding_config_id");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS "user_integration_embedding_config";
    `);

    await queryRunner.query(`
      DROP TABLE IF EXISTS "embedding_config";
    `);
  }
}
