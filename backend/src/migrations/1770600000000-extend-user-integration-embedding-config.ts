import { MigrationInterface, QueryRunner } from 'typeorm';

// Reworks user_integration_embedding_config into a full first-class
// resource (POST/GET/GET:id/PATCH:id/DELETE:id at
// /v1/user-integration-embedding-config, replacing the earlier nested
// attach/detach endpoints under /v1/embedding-config/:userIntegrationId/
// attachments) - see plans/advanced-search-vector-embeddings.md.
//
// Adds:
// - user_id: denormalized from the owning user_integration, same
//   pattern user_integration_content already uses, so ownership-scoped
//   queries don't need a join back to user_integration.
// - chunk_size / chunk_overlap: per-attachment overrides. Lets one
//   embedding_config (one provider/API key) be reused across
//   integrations with different chunking needs without duplicating
//   credentials just to vary chunk size. Null means "use the
//   embedding_config's own config.chunkSize/chunkOverlap".
// - updated_at / deleted_at: this resource now supports updateOne
//   (chunk overrides) and soft delete, like every other resource in
//   this API.
//
// Every statement uses IF NOT EXISTS / IF EXISTS (see
// 1770500000000-create-embedding-config.ts for why) - the one exception
// is ALTER COLUMN ... SET NOT NULL, which has no IF-guard variant in
// Postgres but doesn't need one: it's already a no-op, not an error,
// when the column is already NOT NULL (verified directly against
// Postgres, not assumed).
export class ExtendUserIntegrationEmbeddingConfig1770600000000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "user_integration_embedding_config"
      ADD COLUMN IF NOT EXISTS "user_id" uuid;
    `);

    // Backfill from the owning user_integration before making the
    // column NOT NULL - safe even against an empty table, and safe to
    // re-run (just re-sets the same values).
    await queryRunner.query(`
      UPDATE "user_integration_embedding_config" AS uiec
      SET "user_id" = ui."user_id"
      FROM "user_integration" AS ui
      WHERE ui."id" = uiec."user_integration_id";
    `);

    await queryRunner.query(`
      ALTER TABLE "user_integration_embedding_config"
      ALTER COLUMN "user_id" SET NOT NULL;
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_uiec_user_id"
      ON "user_integration_embedding_config" ("user_id");
    `);

    await queryRunner.query(`
      ALTER TABLE "user_integration_embedding_config"
      ADD COLUMN IF NOT EXISTS "chunk_size" int,
      ADD COLUMN IF NOT EXISTS "chunk_overlap" int,
      ADD COLUMN IF NOT EXISTS "updated_at" timestamptz NOT NULL DEFAULT now(),
      ADD COLUMN IF NOT EXISTS "deleted_at" timestamptz;
    `);

    // Replace the plain unique index with a soft-delete-aware one -
    // otherwise a detach (soft delete) permanently blocks ever
    // re-attaching the same (userIntegrationId, embeddingConfigId) pair.
    // DROP then CREATE (both IF-guarded) is idempotent as a pair
    // regardless of which one, if either, actually ran last time.
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_uiec_user_integration_embedding_config";
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_uiec_user_integration_embedding_config"
      ON "user_integration_embedding_config" ("user_integration_id", "embedding_config_id")
      WHERE "deleted_at" IS NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_uiec_user_integration_embedding_config";
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_uiec_user_integration_embedding_config"
      ON "user_integration_embedding_config" ("user_integration_id", "embedding_config_id");
    `);

    await queryRunner.query(`
      ALTER TABLE "user_integration_embedding_config"
      DROP COLUMN IF EXISTS "deleted_at",
      DROP COLUMN IF EXISTS "updated_at",
      DROP COLUMN IF EXISTS "chunk_overlap",
      DROP COLUMN IF EXISTS "chunk_size";
    `);

    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_uiec_user_id";
    `);

    await queryRunner.query(`
      ALTER TABLE "user_integration_embedding_config"
      DROP COLUMN IF EXISTS "user_id";
    `);
  }
}
