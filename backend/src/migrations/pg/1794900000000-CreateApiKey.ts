import { MigrationInterface, QueryRunner } from 'typeorm';

// Creates the api_key table - per-user, long-lived API keys (Trello TcetCGoM).
// The raw key (a UUID) is shown once at creation and never stored; only its
// SHA-256 hex digest is kept in key_hash (unique + indexed for an O(1) auth
// lookup) alongside last_segment for a masked display. deleted_at provides a
// soft delete so a revoked key's hash is retained but can never authenticate
// again. user_id is a plain indexed uuid (no FK to "user"), matching
// agent_config / integration_config.
export class CreateApiKey1794900000000 implements MigrationInterface {
  name = 'CreateApiKey1794900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "api_key" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "key_hash" character varying(64) NOT NULL, "last_segment" character varying(64) NOT NULL, "name" character varying(255), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_api_key_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_api_key_key_hash" ON "api_key" ("key_hash")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_api_key_user_id" ON "api_key" ("user_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_api_key_user_id"`);
    await queryRunner.query(`DROP INDEX "public"."UQ_api_key_key_hash"`);
    await queryRunner.query(`DROP TABLE "api_key"`);
  }
}
