import { MigrationInterface, QueryRunner } from 'typeorm';

// Creates the rerank_config table - a user's configured cross-encoder
// reranker for the final precision stage of search. Same flat shape as
// rag_config/agent_config (provider + model/base_url/api_key) plus a
// rerank-specific top_n. See backend/src/v1/rerank-config and
// src/common/llm/build-reranker.ts.
export class CreateRerankConfig1794820000000 implements MigrationInterface {
  name = 'CreateRerankConfig1794820000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "rerank_config" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "provider" character varying(100) NOT NULL, "name" character varying(255), "model" text NOT NULL, "base_url" text, "api_key" text, "top_n" integer, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_rerank_config_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_rerank_config_user_id" ON "rerank_config" ("user_id") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_rerank_config_user_id"`);
    await queryRunner.query(`DROP TABLE "rerank_config"`);
  }
}
