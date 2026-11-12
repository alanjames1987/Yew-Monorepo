import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUserIntegrationName1794150000000 implements MigrationInterface {
  name = 'AddUserIntegrationName1794150000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_integration" ADD "name" character varying(255)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_integration" DROP COLUMN "name"`,
    );
  }
}
