import { MigrationInterface, QueryRunner } from 'typeorm';

// Organizations and teams (Trello j6DdErcE). Membership does nothing yet.
//
// Existing accounts are all put in one default organization, on its "Main"
// team. A fresh install has no accounts, so nothing is inserted: the first
// account to be created creates the organization (OrganizationService).
export class CreateOrganizationAndTeam1795080000000 implements MigrationInterface {
  name = 'CreateOrganizationAndTeam1795080000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "organization" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(255) NOT NULL, "is_default" boolean NOT NULL DEFAULT false, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_472c1f99a32def1b0abb219cd67" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_5c95bfd0ded7e266f9e8f36f47" ON "organization"  ("is_default") WHERE "is_default"`,
    );
    await queryRunner.query(
      `CREATE TABLE "organization_user" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "organization_id" uuid NOT NULL, "user_id" uuid NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_902dc005457d79e570677b8a098" UNIQUE ("organization_id", "user_id"), CONSTRAINT "PK_b93269ca4d9016837d22ab6e1e0" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_f29cfb2e32f6d58394bf0ce7e5" ON "organization_user"  ("user_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "team" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "organization_id" uuid NOT NULL, "name" character varying(255) NOT NULL, "is_default" boolean NOT NULL DEFAULT false, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_558dc7813718b23d048649c89ea" UNIQUE ("id", "organization_id"), CONSTRAINT "PK_f57d8293406df4af348402e4b74" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_8f0c6c8b25b1d03132d34d4086" ON "team"  ("organization_id", "is_default") WHERE "is_default"`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_b71618cf6c9cf1d30ff71b0320" ON "team"  ("organization_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "team_user" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "organization_id" uuid NOT NULL, "team_id" uuid NOT NULL, "user_id" uuid NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_8d359395d0718b15545c37c2a0c" UNIQUE ("team_id", "user_id"), CONSTRAINT "PK_add64c4bdc53d926d9c0992bccc" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_562f0ef62c98a72ae37c1ef7d8" ON "team_user"  ("organization_id", "user_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "organization_user" ADD CONSTRAINT "FK_e2aaa5ea0d28c4e9196b107781e" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "organization_user" ADD CONSTRAINT "FK_f29cfb2e32f6d58394bf0ce7e5c" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "team" ADD CONSTRAINT "FK_b71618cf6c9cf1d30ff71b0320a" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "team_user" ADD CONSTRAINT "FK_4c56cc94e82a27b78ed4371e033" FOREIGN KEY ("team_id", "organization_id") REFERENCES "team"("id","organization_id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "team_user" ADD CONSTRAINT "FK_562f0ef62c98a72ae37c1ef7d89" FOREIGN KEY ("organization_id", "user_id") REFERENCES "organization_user"("organization_id","user_id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    await queryRunner.query(
      `INSERT INTO "organization" ("name", "is_default") SELECT 'Default', true WHERE EXISTS (SELECT 1 FROM "user" WHERE "deleted_at" IS NULL)`,
    );
    await queryRunner.query(
      `INSERT INTO "team" ("organization_id", "name", "is_default") SELECT "id", 'Main', true FROM "organization"`,
    );
    await queryRunner.query(
      `INSERT INTO "organization_user" ("organization_id", "user_id") SELECT "organization"."id", "user"."id" FROM "organization" CROSS JOIN "user" WHERE "user"."deleted_at" IS NULL`,
    );
    await queryRunner.query(
      `INSERT INTO "team_user" ("organization_id", "team_id", "user_id") SELECT "team"."organization_id", "team"."id", "organization_user"."user_id" FROM "team" JOIN "organization_user" ON "organization_user"."organization_id" = "team"."organization_id"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "team_user"`);
    await queryRunner.query(`DROP TABLE "organization_user"`);
    await queryRunner.query(`DROP TABLE "team"`);
    await queryRunner.query(`DROP TABLE "organization"`);
  }
}
