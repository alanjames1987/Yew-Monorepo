import { MigrationInterface, QueryRunner } from 'typeorm';

// Creates the user_setting table - a singleton settings row per user (see
// backend/src/v1/user-setting). Holds the user's default config selections,
// one column per config type (embedding/rag/agent/rerank/citation), that
// the search pipeline falls back to when a request doesn't name one. Each
// default_*_config_id is a FK to its config table with ON DELETE SET NULL,
// so deleting a config that is some user's default clears the pointer
// automatically instead of leaving a dangling reference or blocking the
// delete. user_id is unique (one row per user). Separate from the user
// table, which stays purely for auth.
export class CreateUserSetting1794880000000 implements MigrationInterface {
  name = 'CreateUserSetting1794880000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "user_setting" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "default_embedding_config_id" uuid, "default_rag_config_id" uuid, "default_agent_config_id" uuid, "default_rerank_config_id" uuid, "default_citation_config_id" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_user_setting_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_user_setting_user_id" ON "user_setting" ("user_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_setting" ADD CONSTRAINT "FK_user_setting_default_embedding_config_id" FOREIGN KEY ("default_embedding_config_id") REFERENCES "embedding_config"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_setting" ADD CONSTRAINT "FK_user_setting_default_rag_config_id" FOREIGN KEY ("default_rag_config_id") REFERENCES "rag_config"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_setting" ADD CONSTRAINT "FK_user_setting_default_agent_config_id" FOREIGN KEY ("default_agent_config_id") REFERENCES "agent_config"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_setting" ADD CONSTRAINT "FK_user_setting_default_rerank_config_id" FOREIGN KEY ("default_rerank_config_id") REFERENCES "rerank_config"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_setting" ADD CONSTRAINT "FK_user_setting_default_citation_config_id" FOREIGN KEY ("default_citation_config_id") REFERENCES "citation_config"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_setting" DROP CONSTRAINT "FK_user_setting_default_citation_config_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_setting" DROP CONSTRAINT "FK_user_setting_default_rerank_config_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_setting" DROP CONSTRAINT "FK_user_setting_default_agent_config_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_setting" DROP CONSTRAINT "FK_user_setting_default_rag_config_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_setting" DROP CONSTRAINT "FK_user_setting_default_embedding_config_id"`,
    );
    await queryRunner.query(`DROP INDEX "public"."UQ_user_setting_user_id"`);
    await queryRunner.query(`DROP TABLE "user_setting"`);
  }
}
