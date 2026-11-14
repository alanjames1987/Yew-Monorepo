import { MigrationInterface, QueryRunner } from 'typeorm';

export class DropUserIntegrationStatus1794860000000
  implements MigrationInterface
{
  name = 'DropUserIntegrationStatus1794860000000';

  // The connection `status` field (pending/active/error/revoked) drove no
  // behavior: set only at create time, never read except an unused list
  // filter, and never advanced to error/revoked. sync_status is the real
  // status. Drop the column and its enum type.
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_integration" DROP COLUMN "status"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."user_integration_status_enum"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."user_integration_status_enum" AS ENUM('active', 'error', 'revoked', 'pending')`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_integration" ADD "status" "public"."user_integration_status_enum" NOT NULL DEFAULT 'pending'`,
    );
  }
}
