import { MigrationInterface, QueryRunner } from 'typeorm';

// The state that used to live only in Redis: login sessions, the OAuth
// refresh lock, and MCP authorization codes. Access and refresh tokens
// already had tables. Nothing is carried over from Redis - sessions start
// empty, so everyone logs in again once.
export class AddSessionLockAndOauthCode1795070000000 implements MigrationInterface {
  name = 'AddSessionLockAndOauthCode1795070000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "session" ("sid" character varying(255) NOT NULL, "data" jsonb NOT NULL, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_session_sid" PRIMARY KEY ("sid"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_session_expires_at" ON "session" ("expires_at")`,
    );
    await queryRunner.query(
      `CREATE TABLE "oauth_refresh_lock" ("user_integration_id" uuid NOT NULL, "lock_value" uuid NOT NULL, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_oauth_refresh_lock_user_integration_id" PRIMARY KEY ("user_integration_id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "oauth_code" ("code" character varying(255) NOT NULL, "oauth_client_id" uuid NOT NULL, "user_id" uuid NOT NULL, "oauth_consent_id" uuid NOT NULL, "redirect_uri" text NOT NULL, "code_challenge" text NOT NULL, "code_challenge_method" text NOT NULL, "resource" text NOT NULL, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_oauth_code_code" PRIMARY KEY ("code"))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "oauth_code"`);
    await queryRunner.query(`DROP TABLE "oauth_refresh_lock"`);
    await queryRunner.query(`DROP TABLE "session"`);
  }
}
