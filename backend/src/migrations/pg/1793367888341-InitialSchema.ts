import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1793367888341 implements MigrationInterface {
  name = 'InitialSchema1793367888341';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "user" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(255) NOT NULL DEFAULT '', "email" character varying(255) NOT NULL, "password" text NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_e12875dfb3b1d92d7d7c5377e22" UNIQUE ("email"), CONSTRAINT "PK_cace4a159ff9f2512dd42373760" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_056bb4c824391d82acd9251aef" ON "user" ("email") WHERE "deleted_at" IS NULL`,
    );
    await queryRunner.query(
      `CREATE TABLE "search_query" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "query" jsonb NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_5a9a9bd3d184af73ab65c48581d" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_27ada1fdd9d187d0f8bf4d5306" ON "search_query" ("created_at") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_2086acb9d5e0610f0a3931f252" ON "search_query" ("user_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "user_session" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "session_id" character varying(255) NOT NULL, "user_id" uuid NOT NULL, "ip_address" character varying(255), "user_agent" text, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_50c2b6e58a37166dab435111f25" UNIQUE ("session_id"), CONSTRAINT "PK_adf3b49590842ac3cf54cac451a" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_50c2b6e58a37166dab435111f2" ON "user_session" ("session_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_13275383dcdf095ee29f2b3455" ON "user_session" ("user_id") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."user_integration_status_enum" AS ENUM('active', 'error', 'revoked', 'pending')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."user_integration_sync_status_enum" AS ENUM('active', 'paused', 'error', 'REAUTH_REQUIRED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "user_integration" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "integration_id" character varying(255) NOT NULL, "integration_domain" character varying(255) NOT NULL, "credentials" jsonb NOT NULL DEFAULT '{}', "config" jsonb NOT NULL DEFAULT '{}', "meta" jsonb NOT NULL DEFAULT '{}', "status" "public"."user_integration_status_enum" NOT NULL DEFAULT 'pending', "last_sync_at" TIMESTAMP WITH TIME ZONE, "next_sync_at" TIMESTAMP WITH TIME ZONE, "sync_state" jsonb NOT NULL DEFAULT '{}', "sync_status" "public"."user_integration_sync_status_enum" NOT NULL DEFAULT 'active', "poll_interval_minutes" integer NOT NULL DEFAULT '15', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_40932041bfccddf1ed92667864b" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_4504bb838eac5bf9221fae1eb2" ON "user_integration" ("next_sync_at") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_1b5b4282b950ebae0e6460fbf6" ON "user_integration" ("user_id", "id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_a0aede448f2f0d5480ea5bec56" ON "user_integration" ("integration_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_38e384c17193c181087efa9a83" ON "user_integration" ("user_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "user_integration_content" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "user_integration_id" uuid NOT NULL, "integration_domain" character varying(255) NOT NULL, "integration_version" character varying(100), "content" jsonb NOT NULL, "content_size" integer, "external_id" character varying(500), "external_timestamp" TIMESTAMP WITH TIME ZONE, "searchable_text" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_fc126c8be00dad3daf7cd72330e" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_user_integration_content_user_integration_id_external_id" ON "user_integration_content" ("user_integration_id", "external_id") WHERE "deleted_at" IS NULL AND "external_id" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_b8fc763e91bdc2c786da11e42f" ON "user_integration_content" ("integration_domain", "integration_version") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_f71d9175bb090a0b05a8c3c814" ON "user_integration_content" ("external_timestamp") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_3f147c8e29abe4b31b9a440adb" ON "user_integration_content" ("external_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_06faf13b2f01d8fafa01e4cf9c" ON "user_integration_content" ("integration_domain") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_ea96b4454d1825cf355184646c" ON "user_integration_content" ("user_integration_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_f79c86ec99c5837221795c1c12" ON "user_integration_content" ("user_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "embedding_config" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "provider" character varying(100) NOT NULL, "name" character varying(255), "credentials" jsonb NOT NULL DEFAULT '{}', "config" jsonb NOT NULL DEFAULT '{}', "dimension" integer, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_82d893a47fb35fe0868eba22fcf" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_9776dae0d3b711bf63ed247fce" ON "embedding_config" ("user_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "user_integration_embedding_config" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "user_integration_id" uuid NOT NULL, "embedding_config_id" uuid NOT NULL, "chunk_size" integer, "chunk_overlap" integer, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_844dec9855a16a0b002f666655c" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_ed0aca88de8fa4839a832b369e" ON "user_integration_embedding_config" ("user_integration_id", "embedding_config_id") WHERE "deleted_at" IS NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_56c902f81ec1e4bf49596b08e6" ON "user_integration_embedding_config" ("embedding_config_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_f4ece94c07caa08be04530922d" ON "user_integration_embedding_config" ("user_integration_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_98def3f6d1876b8eb2eaee8245" ON "user_integration_embedding_config" ("user_id") `,
    );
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
    await queryRunner.query(
      `ALTER TABLE "search_query" ADD CONSTRAINT "FK_2086acb9d5e0610f0a3931f252f" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_session" ADD CONSTRAINT "FK_13275383dcdf095ee29f2b3455a" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_integration" ADD CONSTRAINT "FK_38e384c17193c181087efa9a836" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_integration_content" ADD CONSTRAINT "FK_f79c86ec99c5837221795c1c121" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_integration_embedding_config" ADD CONSTRAINT "FK_f4ece94c07caa08be04530922d2" FOREIGN KEY ("user_integration_id") REFERENCES "user_integration"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_integration_embedding_config" ADD CONSTRAINT "FK_56c902f81ec1e4bf49596b08e69" FOREIGN KEY ("embedding_config_id") REFERENCES "embedding_config"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_integration_embedding_config" DROP CONSTRAINT "FK_56c902f81ec1e4bf49596b08e69"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_integration_embedding_config" DROP CONSTRAINT "FK_f4ece94c07caa08be04530922d2"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_integration_content" DROP CONSTRAINT "FK_f79c86ec99c5837221795c1c121"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_integration" DROP CONSTRAINT "FK_38e384c17193c181087efa9a836"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_session" DROP CONSTRAINT "FK_13275383dcdf095ee29f2b3455a"`,
    );
    await queryRunner.query(
      `ALTER TABLE "search_query" DROP CONSTRAINT "FK_2086acb9d5e0610f0a3931f252f"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_0feda6bff9ed0a31edf8475394"`,
    );
    await queryRunner.query(`DROP TABLE "agent_config"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_2c78ca63d47a36113d7717a300"`,
    );
    await queryRunner.query(`DROP TABLE "rag_config"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_98def3f6d1876b8eb2eaee8245"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_f4ece94c07caa08be04530922d"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_56c902f81ec1e4bf49596b08e6"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_ed0aca88de8fa4839a832b369e"`,
    );
    await queryRunner.query(`DROP TABLE "user_integration_embedding_config"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_9776dae0d3b711bf63ed247fce"`,
    );
    await queryRunner.query(`DROP TABLE "embedding_config"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_f79c86ec99c5837221795c1c12"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_ea96b4454d1825cf355184646c"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_06faf13b2f01d8fafa01e4cf9c"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_3f147c8e29abe4b31b9a440adb"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_f71d9175bb090a0b05a8c3c814"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_b8fc763e91bdc2c786da11e42f"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_user_integration_content_user_integration_id_external_id"`,
    );
    await queryRunner.query(`DROP TABLE "user_integration_content"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_38e384c17193c181087efa9a83"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_a0aede448f2f0d5480ea5bec56"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_1b5b4282b950ebae0e6460fbf6"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_4504bb838eac5bf9221fae1eb2"`,
    );
    await queryRunner.query(`DROP TABLE "user_integration"`);
    await queryRunner.query(
      `DROP TYPE "public"."user_integration_sync_status_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."user_integration_status_enum"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_13275383dcdf095ee29f2b3455"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_50c2b6e58a37166dab435111f2"`,
    );
    await queryRunner.query(`DROP TABLE "user_session"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_2086acb9d5e0610f0a3931f252"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_27ada1fdd9d187d0f8bf4d5306"`,
    );
    await queryRunner.query(`DROP TABLE "search_query"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_056bb4c824391d82acd9251aef"`,
    );
    await queryRunner.query(`DROP TABLE "user"`);
  }
}
