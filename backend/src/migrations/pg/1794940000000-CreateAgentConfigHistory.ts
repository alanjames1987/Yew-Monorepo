import { MigrationInterface, QueryRunner } from 'typeorm';

// Creates the agent_config_history table - an append-only audit trail for
// agent_config (Trello l9BQ8uCV). One row is written every time an
// agent_config is created or updated, capturing the config's full field state
// at that moment in the `snapshot` jsonb, so we can see what a config was at
// any point in time. agent_config_id FKs the parent with ON DELETE CASCADE, so
// deleting a config removes its history automatically. user_id is the ancestor
// id carried off the parent (cascade-FK rule); both are indexed for the
// scoped/filtered history reads.
export class CreateAgentConfigHistory1794940000000
  implements MigrationInterface
{
  name = 'CreateAgentConfigHistory1794940000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "agent_config_history" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "agent_config_id" uuid NOT NULL, "user_id" uuid NOT NULL, "snapshot" jsonb NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_agent_config_history_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_agent_config_history_agent_config_id" ON "agent_config_history" ("agent_config_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_agent_config_history_user_id" ON "agent_config_history" ("user_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_config_history" ADD CONSTRAINT "FK_agent_config_history_agent_config_id" FOREIGN KEY ("agent_config_id") REFERENCES "agent_config"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "agent_config_history" DROP CONSTRAINT "FK_agent_config_history_agent_config_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_agent_config_history_user_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_agent_config_history_agent_config_id"`,
    );
    await queryRunner.query(`DROP TABLE "agent_config_history"`);
  }
}
