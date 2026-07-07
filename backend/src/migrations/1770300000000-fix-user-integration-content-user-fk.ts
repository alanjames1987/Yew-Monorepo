import { MigrationInterface, QueryRunner } from 'typeorm';

// user_integration_content.user_id should reference user(id) - this
// predates the migration-only convention (created via an earlier
// synchronize(), like the index dropped in
// 1770200000000-drop-user-integration-domain-uniqueness.ts), and ended up
// pointing at the wrong table. The entity's userIntegration relation used
// to double-claim the same user_id column with a composite
// referencedColumnName: 'userId' join into user_integration - see
// UserIntegrationContentEntity - which corrupted this constraint's target.
// That relation has been removed; this migration drops whatever is
// currently registered under this name and recreates it correctly,
// regardless of its current (malformed) definition.
export class FixUserIntegrationContentUserFk1770300000000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "user_integration_content"
      DROP CONSTRAINT IF EXISTS "FK_f79c86ec99c5837221795c1c121";
    `);

    await queryRunner.query(`
      ALTER TABLE "user_integration_content"
      ADD CONSTRAINT "FK_f79c86ec99c5837221795c1c121"
      FOREIGN KEY ("user_id")
      REFERENCES "user" ("id")
      ON DELETE NO ACTION
      ON UPDATE NO ACTION;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Can't reliably restore whatever malformed definition existed before -
    // just drop the corrected constraint.
    await queryRunner.query(`
      ALTER TABLE "user_integration_content"
      DROP CONSTRAINT IF EXISTS "FK_f79c86ec99c5837221795c1c121";
    `);
  }
}
