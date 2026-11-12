import { MigrationInterface, QueryRunner } from 'typeorm';

export class DropUserIntegrationIntegrationId1794200000000
  implements MigrationInterface
{
  name = 'DropUserIntegrationIntegrationId1794200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_a0aede448f2f0d5480ea5bec56"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_integration" DROP COLUMN "integration_id"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_integration" ADD "integration_id" character varying(255) NOT NULL DEFAULT ''`,
    );
    await queryRunner.query(
      `UPDATE "user_integration" SET "integration_id" = "integration_domain"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_integration" ALTER COLUMN "integration_id" DROP DEFAULT`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_a0aede448f2f0d5480ea5bec56" ON "user_integration" ("integration_id") `,
    );
  }
}
