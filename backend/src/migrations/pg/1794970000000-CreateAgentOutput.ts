import { MigrationInterface, QueryRunner } from 'typeorm';

// Creates the agent_output table - the generated agent answer for a search
// (Trello QVKPyvZG). Follows a create-first / update-last lifecycle: a claim
// row is inserted with `output` NULL, then filled in once the agent run
// finishes. search_query_id and agent_config_id both FK their parents with ON
// DELETE CASCADE, so deleting a search or the agent_config used removes the
// answer automatically. A UNIQUE index on search_query_id enforces one
// agent_output per search (the claim/guard backstop); user_id is the ancestor
// id carried off the parent (cascade-FK rule) and is indexed for scoped reads.
export class CreateAgentOutput1794970000000 implements MigrationInterface {
  name = 'CreateAgentOutput1794970000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "agent_output" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "search_query_id" uuid NOT NULL, "agent_config_id" uuid NOT NULL, "output" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_agent_output_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_agent_output_user_id" ON "agent_output" ("user_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_agent_output_search_query_id" ON "agent_output" ("search_query_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_output" ADD CONSTRAINT "FK_agent_output_search_query_id" FOREIGN KEY ("search_query_id") REFERENCES "search_query"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_output" ADD CONSTRAINT "FK_agent_output_agent_config_id" FOREIGN KEY ("agent_config_id") REFERENCES "agent_config"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "agent_output" DROP CONSTRAINT "FK_agent_output_agent_config_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_output" DROP CONSTRAINT "FK_agent_output_search_query_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_agent_output_search_query_id"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_agent_output_user_id"`);
    await queryRunner.query(`DROP TABLE "agent_output"`);
  }
}
