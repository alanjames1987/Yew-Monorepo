import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTutorialStatus1793988989828 implements MigrationInterface {
  name = 'CreateTutorialStatus1793988989828';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."tutorial_status_status_enum" AS ENUM('in_progress', 'completed', 'skipped')`,
    );
    await queryRunner.query(
      `CREATE TABLE "tutorial_status" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "tutorial_name" character varying(255) NOT NULL, "last_step" character varying(255), "status" "public"."tutorial_status_status_enum" NOT NULL DEFAULT 'in_progress', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_tutorial_status_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_tutorial_status_user_id_tutorial_name" ON "tutorial_status" ("user_id", "tutorial_name") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_tutorial_status_user_id" ON "tutorial_status" ("user_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "tutorial_status" ADD CONSTRAINT "FK_tutorial_status_user_id" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tutorial_status" DROP CONSTRAINT "FK_tutorial_status_user_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_tutorial_status_user_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_tutorial_status_user_id_tutorial_name"`,
    );
    await queryRunner.query(`DROP TABLE "tutorial_status"`);
    await queryRunner.query(
      `DROP TYPE "public"."tutorial_status_status_enum"`,
    );
  }
}
