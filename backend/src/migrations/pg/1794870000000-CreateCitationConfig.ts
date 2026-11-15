import { MigrationInterface, QueryRunner } from 'typeorm';

// Creates the citation_config table - a user's configured cross-encoder for
// citation/attribution, which scores source passages against a generated
// summary and keeps only the supported ones. Same flat shape as
// rag_config/agent_config (provider + model/base_url/api_key) plus a
// citation-specific min_confidence support-score cutoff. The SAME kind of
// Cohere-compatible /rerank cross-encoder as rerank_config - see
// backend/src/v1/citation-config and src/common/llm/build-reranker.ts.
export class CreateCitationConfig1794870000000 implements MigrationInterface {
  name = 'CreateCitationConfig1794870000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "citation_config" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "provider" character varying(100) NOT NULL, "name" character varying(255), "model" text NOT NULL, "base_url" text, "api_key" text, "min_confidence" double precision NOT NULL DEFAULT 0.5, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_citation_config_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_citation_config_user_id" ON "citation_config" ("user_id") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_citation_config_user_id"`,
    );
    await queryRunner.query(`DROP TABLE "citation_config"`);
  }
}
