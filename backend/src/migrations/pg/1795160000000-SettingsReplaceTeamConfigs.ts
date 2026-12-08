import { MigrationInterface, QueryRunner } from 'typeorm';

// Team configs are replaced by admins choosing someone's own settings
// (Trello 8rgMr2wW): someone on two teams had no clear answer, while
// everyone has exactly one user_setting. userSetting.*.others lets an admin
// read and change the settings of everyone in their organizations.
export class SettingsReplaceTeamConfigs1795160000000 implements MigrationInterface {
  name = 'SettingsReplaceTeamConfigs1795160000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "team_config"`);
    await queryRunner.query(
      `DELETE FROM "team_grant" WHERE "permission" IN ('teamConfig.readOne', 'teamConfig.updateOne')`,
    );
    await queryRunner.query(
      `DELETE FROM "permission" WHERE "name" IN ('teamConfig.readOne', 'teamConfig.updateOne')`,
    );

    await queryRunner.query(
      `INSERT INTO "permission" ("name") VALUES
       ('userSetting.readOne'), ('userSetting.readOne.others'),
       ('userSetting.updateOne'), ('userSetting.updateOne.others')`,
    );
    // Main teams use Yew Search for themselves, settings included
    await queryRunner.query(
      `INSERT INTO "team_grant" ("team_id", "permission")
       SELECT "team"."id", "permission"."name"
       FROM "team", "permission"
       WHERE "team"."is_default"
         AND "permission"."name" IN ('userSetting.readOne', 'userSetting.updateOne')
       ON CONFLICT DO NOTHING`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "team_grant" WHERE "permission" LIKE 'userSetting.%'`,
    );
    await queryRunner.query(
      `DELETE FROM "permission" WHERE "name" LIKE 'userSetting.%'`,
    );
    await queryRunner.query(
      `CREATE TABLE "team_config" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "organization_id" uuid NOT NULL, "team_id" uuid NOT NULL, "embedding_config_id" uuid, "rag_config_id" uuid, "agent_config_id" uuid, "rerank_config_id" uuid, "citation_config_id" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_81517e8f75c313c1f13772f38b8" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_452d779b7a826d180edc89999d" ON "team_config"  ("team_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "team_config" ADD CONSTRAINT "FK_f93be76a6ec3692e32a1f8e5271" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "team_config" ADD CONSTRAINT "FK_452d779b7a826d180edc89999db" FOREIGN KEY ("team_id") REFERENCES "team"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `INSERT INTO "permission" ("name") VALUES ('teamConfig.readOne'), ('teamConfig.updateOne')`,
    );
  }
}
