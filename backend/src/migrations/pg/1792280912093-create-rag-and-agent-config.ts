import { MigrationInterface, QueryRunner } from 'typeorm';

// Creates rag_config and agent_config (see RagConfigEntity and
// AgentConfigEntity). Constraint/index names match what TypeORM generates
// from the entities with SnakeNamingStrategy, so dev's synchronize and
// this migration agree on the schema.
export class CreateRagAndAgentConfig1792280912093
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "rag_config" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "provider" character varying(100) NOT NULL, "name" character varying(255), "credentials" jsonb NOT NULL DEFAULT '{}', "config" jsonb NOT NULL DEFAULT '{}', "prompt" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_d14bdb94e93727c29c714f712c4" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_2c78ca63d47a36113d7717a300" ON "rag_config" ("user_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "agent_config" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "provider" character varying(100) NOT NULL, "name" character varying(255), "credentials" jsonb NOT NULL DEFAULT '{}', "config" jsonb NOT NULL DEFAULT '{}', "prompt" text, "max_steps" integer NOT NULL DEFAULT '10', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_83e6c09e8553deaa7a84d2806c1" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_0feda6bff9ed0a31edf8475394" ON "agent_config" ("user_id") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_0feda6bff9ed0a31edf8475394"`,
    );
    await queryRunner.query(`DROP TABLE "agent_config"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_2c78ca63d47a36113d7717a300"`,
    );
    await queryRunner.query(`DROP TABLE "rag_config"`);
  }
}
