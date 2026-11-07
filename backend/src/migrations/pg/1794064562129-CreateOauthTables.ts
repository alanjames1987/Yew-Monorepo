import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateOauthTables1794064562129 implements MigrationInterface {
  name = 'CreateOauthTables1794064562129';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // oauth_client

    await queryRunner.query(
      `CREATE TABLE "oauth_client" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "client_id" character varying(255) NOT NULL, "client_name" character varying(255), "redirect_uris" jsonb NOT NULL, "grant_types" jsonb NOT NULL DEFAULT '["authorization_code","refresh_token"]', "response_types" jsonb NOT NULL DEFAULT '["code"]', "token_endpoint_auth_method" character varying(50) NOT NULL DEFAULT 'none', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_oauth_client_client_id" UNIQUE ("client_id"), CONSTRAINT "PK_oauth_client_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_oauth_client_client_id" ON "oauth_client" ("client_id") `,
    );

    // oauth_consent

    await queryRunner.query(
      `CREATE TABLE "oauth_consent" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "oauth_client_id" uuid NOT NULL, "scope" jsonb NOT NULL DEFAULT '[]', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_oauth_consent_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_oauth_consent_user_id_oauth_client_id" ON "oauth_consent" ("user_id", "oauth_client_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_oauth_consent_user_id" ON "oauth_consent" ("user_id") `,
    );

    // oauth_access_token

    await queryRunner.query(
      `CREATE TABLE "oauth_access_token" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "token" character varying(255) NOT NULL, "oauth_client_id" uuid NOT NULL, "user_id" uuid NOT NULL, "oauth_consent_id" uuid NOT NULL, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_oauth_access_token_token" UNIQUE ("token"), CONSTRAINT "PK_oauth_access_token_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_oauth_access_token_token" ON "oauth_access_token" ("token") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_oauth_access_token_user_id" ON "oauth_access_token" ("user_id") `,
    );

    // oauth_refresh_token

    await queryRunner.query(
      `CREATE TABLE "oauth_refresh_token" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "token" character varying(255) NOT NULL, "oauth_client_id" uuid NOT NULL, "user_id" uuid NOT NULL, "oauth_consent_id" uuid NOT NULL, "access_token_id" uuid NOT NULL, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_oauth_refresh_token_token" UNIQUE ("token"), CONSTRAINT "PK_oauth_refresh_token_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_oauth_refresh_token_token" ON "oauth_refresh_token" ("token") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_oauth_refresh_token_user_id" ON "oauth_refresh_token" ("user_id") `,
    );

    // Foreign keys

    await queryRunner.query(
      `ALTER TABLE "oauth_consent" ADD CONSTRAINT "FK_oauth_consent_user_id" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_consent" ADD CONSTRAINT "FK_oauth_consent_oauth_client_id" FOREIGN KEY ("oauth_client_id") REFERENCES "oauth_client"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_access_token" ADD CONSTRAINT "FK_oauth_access_token_oauth_client_id" FOREIGN KEY ("oauth_client_id") REFERENCES "oauth_client"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_access_token" ADD CONSTRAINT "FK_oauth_access_token_user_id" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_access_token" ADD CONSTRAINT "FK_oauth_access_token_oauth_consent_id" FOREIGN KEY ("oauth_consent_id") REFERENCES "oauth_consent"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_refresh_token" ADD CONSTRAINT "FK_oauth_refresh_token_oauth_client_id" FOREIGN KEY ("oauth_client_id") REFERENCES "oauth_client"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_refresh_token" ADD CONSTRAINT "FK_oauth_refresh_token_user_id" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_refresh_token" ADD CONSTRAINT "FK_oauth_refresh_token_oauth_consent_id" FOREIGN KEY ("oauth_consent_id") REFERENCES "oauth_consent"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_refresh_token" ADD CONSTRAINT "FK_oauth_refresh_token_access_token_id" FOREIGN KEY ("access_token_id") REFERENCES "oauth_access_token"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "oauth_refresh_token" DROP CONSTRAINT "FK_oauth_refresh_token_access_token_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_refresh_token" DROP CONSTRAINT "FK_oauth_refresh_token_oauth_consent_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_refresh_token" DROP CONSTRAINT "FK_oauth_refresh_token_user_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_refresh_token" DROP CONSTRAINT "FK_oauth_refresh_token_oauth_client_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_access_token" DROP CONSTRAINT "FK_oauth_access_token_oauth_consent_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_access_token" DROP CONSTRAINT "FK_oauth_access_token_user_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_access_token" DROP CONSTRAINT "FK_oauth_access_token_oauth_client_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_consent" DROP CONSTRAINT "FK_oauth_consent_oauth_client_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_consent" DROP CONSTRAINT "FK_oauth_consent_user_id"`,
    );

    await queryRunner.query(
      `DROP INDEX "public"."IDX_oauth_refresh_token_user_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_oauth_refresh_token_token"`,
    );
    await queryRunner.query(`DROP TABLE "oauth_refresh_token"`);

    await queryRunner.query(
      `DROP INDEX "public"."IDX_oauth_access_token_user_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_oauth_access_token_token"`,
    );
    await queryRunner.query(`DROP TABLE "oauth_access_token"`);

    await queryRunner.query(`DROP INDEX "public"."IDX_oauth_consent_user_id"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_oauth_consent_user_id_oauth_client_id"`,
    );
    await queryRunner.query(`DROP TABLE "oauth_consent"`);

    await queryRunner.query(`DROP INDEX "public"."IDX_oauth_client_client_id"`);
    await queryRunner.query(`DROP TABLE "oauth_client"`);
  }
}
