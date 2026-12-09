import { MigrationInterface, QueryRunner } from 'typeorm';

// Invitations to sign up: a link whose random id is the
// credential, for one email, into one organization and team. invitation.*
// is its own permission, apart from user.createOne. Admins teams hold `*`,
// so nobody else is granted it here.
export class Invitations1795170000000 implements MigrationInterface {
  name = 'Invitations1795170000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "invitation" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "email" character varying(255) NOT NULL, "organization_id" uuid NOT NULL, "team_id" uuid NOT NULL, "created_by_user_id" uuid NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_beb994737756c0f18a1c1f8669c" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_2bfb86d32f9b9fb6913a4ab7f8" ON "invitation"  ("created_by_user_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_de7c148c7834d738ac7113f3dd" ON "invitation"  ("organization_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "invitation" ADD CONSTRAINT "FK_de7c148c7834d738ac7113f3dd8" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "invitation" ADD CONSTRAINT "FK_fa58b71737294277c1ddbeb6506" FOREIGN KEY ("team_id", "organization_id") REFERENCES "team"("id","organization_id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "invitation" ADD CONSTRAINT "FK_2bfb86d32f9b9fb6913a4ab7f88" FOREIGN KEY ("created_by_user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `INSERT INTO "permission" ("name") VALUES
       ('invitation.createOne'), ('invitation.createOne.others'),
       ('invitation.readMany'), ('invitation.readMany.others'),
       ('invitation.readOne'), ('invitation.readOne.others'),
       ('invitation.deleteOne'), ('invitation.deleteOne.others')`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "team_grant" WHERE "permission" LIKE 'invitation.%'`,
    );
    await queryRunner.query(
      `DELETE FROM "permission" WHERE "name" LIKE 'invitation.%'`,
    );
    await queryRunner.query(`DROP TABLE "invitation"`);
  }
}
