import { MigrationInterface, QueryRunner } from 'typeorm';

// Permissions and grants (Trello jvDLQgTu). Nothing reads grants yet.
//
// The permission list is copied here rather than imported from
// permission.list.ts, so this migration keeps doing the same thing after the
// list changes. A later permission is added by a later migration.
//
// Everyone gets `*` in every organization they belong to, so access stays
// what it was before permissions existed.
const PERMISSIONS = [
  '*',
  'organization.readOne',
  'organization.updateOne',
  'organizationUser.createOne',
  'organizationUser.readMany',
  'organizationUser.readOne',
  'organizationUser.deleteOne',
  'team.createOne',
  'team.readMany',
  'team.readOne',
  'team.updateOne',
  'team.deleteOne',
  'teamUser.createOne',
  'teamUser.readMany',
  'teamUser.readOne',
  'teamUser.deleteOne',
  'embeddingConfig.createOne',
  'embeddingConfig.readMany',
  'embeddingConfig.readOne',
  'embeddingConfig.updateOne',
  'embeddingConfig.deleteOne',
  'rerankConfig.createOne',
  'rerankConfig.readMany',
  'rerankConfig.readOne',
  'rerankConfig.updateOne',
  'rerankConfig.deleteOne',
  'ragConfig.createOne',
  'ragConfig.readMany',
  'ragConfig.readOne',
  'ragConfig.updateOne',
  'ragConfig.deleteOne',
  'agentConfig.createOne',
  'agentConfig.readMany',
  'agentConfig.readOne',
  'agentConfig.updateOne',
  'agentConfig.deleteOne',
  'citationConfig.createOne',
  'citationConfig.readMany',
  'citationConfig.readOne',
  'citationConfig.updateOne',
  'citationConfig.deleteOne',
  'integrationConfig.createOne',
  'integrationConfig.readMany',
  'integrationConfig.readOne',
  'integrationConfig.updateOne',
  'integrationConfig.deleteOne',
  'oauthClient.readMany',
  'oauthClient.readOne',
  'oauthClient.deleteOne',
  'user.createOne',
  'user.readMany',
  'user.readMany.others',
  'user.readOne',
  'user.readOne.others',
  'user.updateOne',
  'user.updateOne.others',
  'user.deleteOne',
  'user.deleteOne.others',
  'userIntegration.createOne',
  'userIntegration.createOne.others',
  'userIntegration.readMany',
  'userIntegration.readMany.others',
  'userIntegration.readOne',
  'userIntegration.readOne.others',
  'userIntegration.updateOne',
  'userIntegration.updateOne.others',
  'userIntegration.deleteOne',
  'userIntegration.deleteOne.others',
  'userIntegration.sync',
  'userIntegration.sync.others',
  'userIntegrationContent.readMany',
  'userIntegrationContent.readMany.others',
  'userIntegrationContent.readOne',
  'userIntegrationContent.readOne.others',
  'userIntegrationContentTask.readMany',
  'userIntegrationContentTask.readMany.others',
  'userIntegrationContentTask.readOne',
  'userIntegrationContentTask.readOne.others',
  'userIntegrationEmbeddingConfig.createOne',
  'userIntegrationEmbeddingConfig.createOne.others',
  'userIntegrationEmbeddingConfig.readMany',
  'userIntegrationEmbeddingConfig.readMany.others',
  'userIntegrationEmbeddingConfig.readOne',
  'userIntegrationEmbeddingConfig.readOne.others',
  'userIntegrationEmbeddingConfig.deleteOne',
  'userIntegrationEmbeddingConfig.deleteOne.others',
  'userIntegrationEmbeddingConfig.reindex',
  'userIntegrationEmbeddingConfig.reindex.others',
  'search.results',
  'search.results.others',
  'search.rag',
  'search.rag.others',
  'search.agent',
  'search.agent.others',
  'searchQuery.readMany',
  'searchQuery.readMany.others',
  'searchQuery.readOne',
  'searchQuery.readOne.others',
  'ragOutput.readMany',
  'ragOutput.readMany.others',
  'agentOutput.readMany',
  'agentOutput.readMany.others',
  'apiKey.createOne',
  'apiKey.createOne.others',
  'apiKey.readMany',
  'apiKey.readMany.others',
  'apiKey.readOne',
  'apiKey.readOne.others',
  'apiKey.updateOne',
  'apiKey.updateOne.others',
  'apiKey.deleteOne',
  'apiKey.deleteOne.others',
  'userSession.readMany',
  'userSession.readMany.others',
  'userSession.readOne',
  'userSession.readOne.others',
  'userSession.deleteOne',
  'userSession.deleteOne.others',
  'oauthAccessToken.readMany',
  'oauthAccessToken.readMany.others',
  'oauthAccessToken.readOne',
  'oauthAccessToken.readOne.others',
  'oauthAccessToken.deleteOne',
  'oauthAccessToken.deleteOne.others',
  'oauthRefreshToken.readMany',
  'oauthRefreshToken.readMany.others',
  'oauthRefreshToken.readOne',
  'oauthRefreshToken.readOne.others',
  'oauthRefreshToken.deleteOne',
  'oauthRefreshToken.deleteOne.others',
  'oauthConsent.readMany',
  'oauthConsent.readMany.others',
  'oauthConsent.readOne',
  'oauthConsent.readOne.others',
  'oauthConsent.deleteOne',
  'oauthConsent.deleteOne.others',
];

export class CreatePermissionAndGrant1795110000000 implements MigrationInterface {
  name = 'CreatePermissionAndGrant1795110000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "permission" ("name" character varying(255) NOT NULL, CONSTRAINT "PK_240853a0c3353c25fb12434ad33" PRIMARY KEY ("name"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "grant" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "organization_id" uuid, "team_id" uuid, "permission" character varying(255) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_grant_organization_or_team" CHECK (("organization_id" IS NULL) <> ("team_id" IS NULL)), CONSTRAINT "PK_451b51b02b610d55f542c542aa2" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_433ff66f75af8d43db0a460bca" ON "grant"  ("team_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_2d0607a2f88e9df242cd06271a" ON "grant"  ("organization_id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_ab67bcad8b271a505b8a3610e4" ON "grant"  ("user_id", "team_id", "permission") WHERE "team_id" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_3da35c7606c8b4d22b8cd3cdea" ON "grant"  ("user_id", "organization_id", "permission") WHERE "organization_id" IS NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "grant" ADD CONSTRAINT "FK_112a5ba4a39ab13610e3b6793a9" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "grant" ADD CONSTRAINT "FK_2d0607a2f88e9df242cd06271a6" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "grant" ADD CONSTRAINT "FK_433ff66f75af8d43db0a460bca9" FOREIGN KEY ("team_id") REFERENCES "team"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "grant" ADD CONSTRAINT "FK_1aeb2dac590f1bcb326d5e351bf" FOREIGN KEY ("permission") REFERENCES "permission"("name") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "grant" ADD CONSTRAINT "FK_072d7699e3e4f4563fa990a10cb" FOREIGN KEY ("organization_id", "user_id") REFERENCES "organization_user"("organization_id","user_id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "grant" ADD CONSTRAINT "FK_895de344697bd2d68b646ad18c1" FOREIGN KEY ("team_id", "user_id") REFERENCES "team_user"("team_id","user_id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    await queryRunner.query(
      `INSERT INTO "permission" ("name") SELECT unnest($1::varchar[])`,
      [PERMISSIONS],
    );
    await queryRunner.query(
      `INSERT INTO "grant" ("user_id", "organization_id", "permission") SELECT "user_id", "organization_id", '*' FROM "organization_user"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "grant"`);
    await queryRunner.query(`DROP TABLE "permission"`);
  }
}
