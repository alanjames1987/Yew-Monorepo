import { MigrationInterface, QueryRunner } from 'typeorm';

// Adds integration_version to user_integration_content, so a row records
// which version of the integration (IntegrationManifest.version) produced
// it. Lets a future migration target only rows produced by a specific
// integration version if that integration's output shape changes. Existing
// rows get NULL - meaning "produced before this feature existed" - and are
// not backfilled.
export class AddUserIntegrationContentIntegrationVersion1770400000000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "user_integration_content"
      ADD COLUMN "integration_version" varchar(100);
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_user_integration_content_domain_version"
      ON "user_integration_content" ("integration_domain", "integration_version");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_user_integration_content_domain_version";
    `);

    await queryRunner.query(`
      ALTER TABLE "user_integration_content"
      DROP COLUMN IF EXISTS "integration_version";
    `);
  }
}
