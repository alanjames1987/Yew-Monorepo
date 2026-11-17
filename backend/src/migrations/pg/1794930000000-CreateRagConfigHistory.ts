import { MigrationInterface, QueryRunner } from 'typeorm';

// Creates the rag_config_history table - an append-only audit trail that
// snapshots a rag_config every time it's created or updated, so the config at
// any past point in time can be reconstructed (Trello Wyn4O8uH). Written by
// RagConfigService after every create/update. user_id is carried down from
// the parent rag_config (cascade-FK rule). The rag_config_id FK is
// ON DELETE CASCADE, so a deleted config takes its history with it.
// See backend/src/v1/rag-config-history.
export class CreateRagConfigHistory1794930000000 implements MigrationInterface {
  name = 'CreateRagConfigHistory1794930000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "rag_config_history" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "rag_config_id" uuid NOT NULL, "user_id" uuid NOT NULL, "snapshot" jsonb NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_rag_config_history_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_rag_config_history_rag_config_id" ON "rag_config_history" ("rag_config_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_rag_config_history_user_id" ON "rag_config_history" ("user_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "rag_config_history" ADD CONSTRAINT "FK_rag_config_history_rag_config_id" FOREIGN KEY ("rag_config_id") REFERENCES "rag_config"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "rag_config_history" DROP CONSTRAINT "FK_rag_config_history_rag_config_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_rag_config_history_user_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_rag_config_history_rag_config_id"`,
    );
    await queryRunner.query(`DROP TABLE "rag_config_history"`);
  }
}
