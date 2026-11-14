import { MigrationInterface, QueryRunner } from 'typeorm';

export class DropUserIntegrationMeta1794840000000
  implements MigrationInterface
{
  name = 'DropUserIntegrationMeta1794840000000';

  // `meta` was a generic jsonb bag that nothing ever read - it was only ever
  // written through on create/update and returned in the DTO, never consumed
  // for any logic. Dropping it as part of the user_integration schema cleanup
  // (sibling to DropUserIntegrationIntegrationId). config + sync_state stay;
  // they are load-bearing.
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_integration" DROP COLUMN "meta"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_integration" ADD "meta" jsonb NOT NULL DEFAULT '{}'`,
    );
  }
}
