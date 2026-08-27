import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1700000000000 implements MigrationInterface {
  name = 'InitialSchema1700000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "user" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(255) NOT NULL DEFAULT '', "email" character varying(255) NOT NULL, "password" text NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_e12875dfb3b1d92d7d7c5377e22" UNIQUE ("email"), CONSTRAINT "PK_cace4a159ff9f2512dd42373760" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_d0012b9482ca5b4f270e6fdb5e" ON "user" ("email") WHERE "deletedAt" IS NULL`,
    );
    await queryRunner.query(
      `CREATE TABLE "search_query" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "query" jsonb NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "user_id" uuid, CONSTRAINT "PK_5a9a9bd3d184af73ab65c48581d" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_77feb14e8ecef530895ec56620" ON "search_query" ("createdAt") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_376b460cf3caf8f83420647b05" ON "search_query" ("userId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "user_session" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "sessionId" character varying(255) NOT NULL, "userId" uuid NOT NULL, "ipAddress" character varying(255), "userAgent" text, "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "user_id" uuid, CONSTRAINT "UQ_122ac0140676b89411d43901c5d" UNIQUE ("sessionId"), CONSTRAINT "PK_adf3b49590842ac3cf54cac451a" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_122ac0140676b89411d43901c5" ON "user_session" ("sessionId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_b5eb7aa08382591e7c2d1244fe" ON "user_session" ("userId") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."user_integration_status_enum" AS ENUM('active', 'error', 'revoked', 'pending')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."user_integration_syncstatus_enum" AS ENUM('active', 'paused', 'error', 'REAUTH_REQUIRED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "user_integration" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "integrationId" character varying(255) NOT NULL, "integrationDomain" character varying(255) NOT NULL, "credentials" jsonb NOT NULL DEFAULT '{}', "config" jsonb NOT NULL DEFAULT '{}', "meta" jsonb NOT NULL DEFAULT '{}', "status" "public"."user_integration_status_enum" NOT NULL DEFAULT 'pending', "lastSyncAt" TIMESTAMP WITH TIME ZONE, "nextSyncAt" TIMESTAMP WITH TIME ZONE, "syncState" jsonb NOT NULL DEFAULT '{}', "syncStatus" "public"."user_integration_syncstatus_enum" NOT NULL DEFAULT 'active', "pollIntervalMinutes" integer NOT NULL DEFAULT '15', "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, "user_id" uuid, CONSTRAINT "PK_40932041bfccddf1ed92667864b" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_ef44eb4a456ce36d6fee5650ac" ON "user_integration" ("nextSyncAt") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_beab5697fd7d47dc27afcdfdb7" ON "user_integration" ("userId", "id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_0592cd1351bc5b008a8b6bad93" ON "user_integration" ("integrationId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_f65f2e8ad23133abd53e72d9ca" ON "user_integration" ("userId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "user_integration_content" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "userIntegrationId" uuid NOT NULL, "integrationDomain" character varying(255) NOT NULL, "integrationVersion" character varying(100), "content" jsonb NOT NULL, "contentSize" integer, "externalId" character varying(500), "externalTimestamp" TIMESTAMP WITH TIME ZONE, "searchableText" text, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, "user_id" uuid, CONSTRAINT "PK_fc126c8be00dad3daf7cd72330e" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_user_integration_content_user_integration_id_external_id" ON "user_integration_content" ("userIntegrationId", "externalId") WHERE "deletedAt" IS NULL AND "externalId" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_20e67fe5da36b8cf9fff04f8d5" ON "user_integration_content" ("integrationDomain", "integrationVersion") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_55ccdb155219056b8a3b28d3dc" ON "user_integration_content" ("externalTimestamp") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_4bf0315ca301264df2cdb67749" ON "user_integration_content" ("externalId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_9fc20423d04471e10cf21dc510" ON "user_integration_content" ("integrationDomain") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_69950a692caf4ee3cb5d180a05" ON "user_integration_content" ("userIntegrationId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_97b54c15dad29657a4abc7a118" ON "user_integration_content" ("userId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "embedding_config" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "provider" character varying(100) NOT NULL, "credentials" jsonb NOT NULL DEFAULT '{}', "config" jsonb NOT NULL DEFAULT '{}', "dimension" integer, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_82d893a47fb35fe0868eba22fcf" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_cf7cd5d369a00b877fafbdc0db" ON "embedding_config" ("userId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "user_integration_embedding_config" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "userIntegrationId" uuid NOT NULL, "embeddingConfigId" uuid NOT NULL, "chunkSize" integer, "chunkOverlap" integer, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, "user_integration_id" uuid, "embedding_config_id" uuid, CONSTRAINT "PK_844dec9855a16a0b002f666655c" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_add855248e943eaa6933e01b36" ON "user_integration_embedding_config" ("userIntegrationId", "embeddingConfigId") WHERE "deletedAt" IS NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_d89a5e882b8f37e47e80f4aded" ON "user_integration_embedding_config" ("embeddingConfigId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_eb98cf7bc8ef0741009f0ef45a" ON "user_integration_embedding_config" ("userIntegrationId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_b00cdc5050a429a53d4cdffe50" ON "user_integration_embedding_config" ("userId") `,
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
      `DROP INDEX "public"."IDX_b00cdc5050a429a53d4cdffe50"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_eb98cf7bc8ef0741009f0ef45a"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_d89a5e882b8f37e47e80f4aded"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_add855248e943eaa6933e01b36"`,
    );
    await queryRunner.query(`DROP TABLE "user_integration_embedding_config"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_cf7cd5d369a00b877fafbdc0db"`,
    );
    await queryRunner.query(`DROP TABLE "embedding_config"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_97b54c15dad29657a4abc7a118"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_69950a692caf4ee3cb5d180a05"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_9fc20423d04471e10cf21dc510"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_4bf0315ca301264df2cdb67749"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_55ccdb155219056b8a3b28d3dc"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_20e67fe5da36b8cf9fff04f8d5"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_user_integration_content_user_integration_id_external_id"`,
    );
    await queryRunner.query(`DROP TABLE "user_integration_content"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_f65f2e8ad23133abd53e72d9ca"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_0592cd1351bc5b008a8b6bad93"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_beab5697fd7d47dc27afcdfdb7"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_ef44eb4a456ce36d6fee5650ac"`,
    );
    await queryRunner.query(`DROP TABLE "user_integration"`);
    await queryRunner.query(
      `DROP TYPE "public"."user_integration_syncstatus_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."user_integration_status_enum"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_b5eb7aa08382591e7c2d1244fe"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_122ac0140676b89411d43901c5"`,
    );
    await queryRunner.query(`DROP TABLE "user_session"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_376b460cf3caf8f83420647b05"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_77feb14e8ecef530895ec56620"`,
    );
    await queryRunner.query(`DROP TABLE "search_query"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_d0012b9482ca5b4f270e6fdb5e"`,
    );
    await queryRunner.query(`DROP TABLE "user"`);
  }
}
