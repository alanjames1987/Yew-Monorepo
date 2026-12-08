import { MigrationInterface, QueryRunner } from 'typeorm';

// Permissions for seeing and changing other people's grants (Trello
// 8rgMr2wW). Nobody is given them: owners have them through `*`.
export class AddGrantPermissions1795130000000 implements MigrationInterface {
  name = 'AddGrantPermissions1795130000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO "permission" ("name") VALUES ('grant.readMany'), ('grant.updateMany')`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "grant" WHERE "permission" IN ('grant.readMany', 'grant.updateMany')`,
    );
    await queryRunner.query(
      `DELETE FROM "permission" WHERE "name" IN ('grant.readMany', 'grant.updateMany')`,
    );
  }
}
