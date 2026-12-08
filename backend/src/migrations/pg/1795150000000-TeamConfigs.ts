import { MigrationInterface, QueryRunner } from 'typeorm';

// The configs a team searches with (Trello 8rgMr2wW). People on a team
// search, summarize and ask agents with its configs without being able to
// read them; teamConfig.* lets admins set them.
export class TeamConfigs1795150000000 implements MigrationInterface {
  name = 'TeamConfigs1795150000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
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
      `ALTER TABLE "team_config" ADD CONSTRAINT "FK_53a0138e0be4cf4be01cb12c7c8" FOREIGN KEY ("embedding_config_id") REFERENCES "embedding_config"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "team_config" ADD CONSTRAINT "FK_af3b75b2c4f665e94b054814256" FOREIGN KEY ("rag_config_id") REFERENCES "rag_config"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "team_config" ADD CONSTRAINT "FK_42228af2aec6be9da904479a0b2" FOREIGN KEY ("agent_config_id") REFERENCES "agent_config"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "team_config" ADD CONSTRAINT "FK_aeced7f92cf45e6f8c927d24530" FOREIGN KEY ("rerank_config_id") REFERENCES "rerank_config"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "team_config" ADD CONSTRAINT "FK_c903449f0552745cc78e202cbf6" FOREIGN KEY ("citation_config_id") REFERENCES "citation_config"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `INSERT INTO "permission" ("name") VALUES ('teamConfig.readOne'), ('teamConfig.updateOne')`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "team_config"`);
    await queryRunner.query(
      `DELETE FROM "team_grant" WHERE "permission" IN ('teamConfig.readOne', 'teamConfig.updateOne')`,
    );
    await queryRunner.query(
      `DELETE FROM "permission" WHERE "name" IN ('teamConfig.readOne', 'teamConfig.updateOne')`,
    );
  }
}
