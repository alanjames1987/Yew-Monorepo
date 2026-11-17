import { MigrationInterface, QueryRunner } from 'typeorm';

// Creates the rag_output table - the generated RAG summary for a single search
// (Trello 5z1xohjf). Follows a create-first / update-last lifecycle: a claim
// row is inserted with `output` NULL, then filled once the summary is ready.
// Exactly one rag_output per search_query is enforced by a UNIQUE index on
// search_query_id. Both the search_query_id and rag_config_id FKs are
// ON DELETE CASCADE, so a deleted search or config takes its summary with it.
// user_id is carried down from the parent search_query (cascade-FK rule).
// See backend/src/v1/rag-output.
export class CreateRagOutput1794960000000 implements MigrationInterface {
  name = 'CreateRagOutput1794960000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "rag_output" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "search_query_id" uuid NOT NULL, "rag_config_id" uuid NOT NULL, "output" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_rag_output_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_rag_output_search_query_id" ON "rag_output" ("search_query_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_rag_output_user_id" ON "rag_output" ("user_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "rag_output" ADD CONSTRAINT "FK_rag_output_search_query_id" FOREIGN KEY ("search_query_id") REFERENCES "search_query"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "rag_output" ADD CONSTRAINT "FK_rag_output_rag_config_id" FOREIGN KEY ("rag_config_id") REFERENCES "rag_config"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "rag_output" DROP CONSTRAINT "FK_rag_output_rag_config_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "rag_output" DROP CONSTRAINT "FK_rag_output_search_query_id"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_rag_output_user_id"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_rag_output_search_query_id"`,
    );
    await queryRunner.query(`DROP TABLE "rag_output"`);
  }
}
