import { MigrationInterface, QueryRunner } from 'typeorm';

// Creates the integration_config table - per-user, per-integration-domain
// config for an integration *type* (Trello X3rgINAD), e.g. a user's own Google
// OAuth client id/secret for Gmail. One row per (user_id, integration_domain),
// enforced by a unique index. `credentials` is a jsonb bag of the configFlow
// field values, stored cleartext for this pass (encryption at rest is later).
// user_id is a plain indexed uuid (no FK to "user"), matching agent_config.
export class CreateIntegrationConfig1794890000000
  implements MigrationInterface
{
  name = 'CreateIntegrationConfig1794890000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "integration_config" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "integration_domain" character varying(255) NOT NULL, "credentials" jsonb NOT NULL DEFAULT '{}', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_integration_config_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_integration_config_user_id" ON "integration_config" ("user_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_integration_config_user_id_integration_domain" ON "integration_config" ("user_id", "integration_domain")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."UQ_integration_config_user_id_integration_domain"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_integration_config_user_id"`,
    );
    await queryRunner.query(`DROP TABLE "integration_config"`);
  }
}
