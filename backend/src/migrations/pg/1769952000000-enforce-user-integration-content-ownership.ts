import { MigrationInterface, QueryRunner } from 'typeorm';

export class EnforceUserIntegrationContentOwnership1769952000000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    // Required so PostgreSQL can support composite FK lookups by (user_id, id).
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_user_integration_user_id_id"
      ON "user_integration" ("user_id", "id");
    `);

    // Backfill any inconsistent rows so constraint creation does not fail.
    // user_integration is the source of truth for ownership.
    await queryRunner.query(`
      UPDATE "user_integration_content" AS uic
      SET "user_id" = ui."user_id"
      FROM "user_integration" AS ui
      WHERE uic."user_integration_id" = ui."id"
        AND uic."user_id" IS DISTINCT FROM ui."user_id";
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'FK_user_integration_content_user_id_user_integration_id'
        ) THEN
          ALTER TABLE "user_integration_content"
          ADD CONSTRAINT "FK_user_integration_content_user_id_user_integration_id"
          FOREIGN KEY ("user_id", "user_integration_id")
          REFERENCES "user_integration" ("user_id", "id")
          ON DELETE NO ACTION
          ON UPDATE NO ACTION;
        END IF;
      END
      $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "user_integration_content"
      DROP CONSTRAINT IF EXISTS "FK_user_integration_content_user_id_user_integration_id";
    `);

    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_user_integration_user_id_id";
    `);
  }
}
