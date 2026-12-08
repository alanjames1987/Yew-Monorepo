import { MigrationInterface, QueryRunner } from 'typeorm';

// Permissions belong to teams, not people (Trello 8rgMr2wW).
//
// - team_grant replaces grant: one permission held by one team
// - every organization gets an Admins team holding `*`, with everyone who
//   held `*` there, and its owner, on it
// - every organization's Main team gets MEMBER_PERMISSIONS: use Yew Search
//   for yourself, and nothing of anyone else's
// - grants people held on a team become that team's; grants people held on
//   an organization (other than `*`) are dropped
// - grant.* permissions become teamGrant.*
// - team_user_integration: an integration's owner shares it with a team,
//   and only shared integrations reach a team's `.others` permissions
//
// The member list is copied here rather than imported, so this migration
// keeps doing the same thing after the list changes.
const MEMBER_PERMISSIONS = [
  'teamUserIntegration.createOne',
  'teamUserIntegration.readMany',
  'teamUserIntegration.deleteOne',
  'organization.readOne',
  'organizationUser.readMany',
  'organizationUser.readOne',
  'team.readMany',
  'team.readOne',
  'teamUser.readMany',
  'teamUser.readOne',
  'embeddingConfig.readMany',
  'embeddingConfig.readOne',
  'rerankConfig.readMany',
  'rerankConfig.readOne',
  'ragConfig.readMany',
  'ragConfig.readOne',
  'agentConfig.readMany',
  'agentConfig.readOne',
  'citationConfig.readMany',
  'citationConfig.readOne',
  'integrationConfig.createOne',
  'integrationConfig.readMany',
  'integrationConfig.readOne',
  'integrationConfig.updateOne',
  'integrationConfig.deleteOne',
  'oauthClient.readMany',
  'oauthClient.readOne',
  'user.readMany',
  'user.readOne',
  'user.updateOne',
  'user.deleteOne',
  'userIntegration.createOne',
  'userIntegration.readMany',
  'userIntegration.readOne',
  'userIntegration.updateOne',
  'userIntegration.deleteOne',
  'userIntegration.sync',
  'userIntegrationContent.readMany',
  'userIntegrationContent.readOne',
  'userIntegrationContentTask.readMany',
  'userIntegrationContentTask.readOne',
  'userIntegrationEmbeddingConfig.createOne',
  'userIntegrationEmbeddingConfig.readMany',
  'userIntegrationEmbeddingConfig.readOne',
  'userIntegrationEmbeddingConfig.deleteOne',
  'userIntegrationEmbeddingConfig.reindex',
  'search.results',
  'search.rag',
  'search.agent',
  'searchQuery.readMany',
  'searchQuery.readOne',
  'ragOutput.readMany',
  'agentOutput.readMany',
  'apiKey.createOne',
  'apiKey.readMany',
  'apiKey.readOne',
  'apiKey.updateOne',
  'apiKey.deleteOne',
  'userSession.readMany',
  'userSession.readOne',
  'userSession.deleteOne',
  'oauthAccessToken.readMany',
  'oauthAccessToken.readOne',
  'oauthAccessToken.deleteOne',
  'oauthRefreshToken.readMany',
  'oauthRefreshToken.readOne',
  'oauthRefreshToken.deleteOne',
  'oauthConsent.readMany',
  'oauthConsent.readOne',
  'oauthConsent.deleteOne',
];

export class TeamGrants1795140000000 implements MigrationInterface {
  name = 'TeamGrants1795140000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "team_grant" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "team_id" uuid NOT NULL, "permission" character varying(255) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_a07ad4cf20d84bbd4aed675d4aa" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_bf95eb716c645df9d318c059d0" ON "team_grant"  ("team_id", "permission") `,
    );
    await queryRunner.query(
      `ALTER TABLE "team_grant" ADD CONSTRAINT "FK_4ec018c1c6a3af9730e22afa120" FOREIGN KEY ("team_id") REFERENCES "team"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "team_grant" ADD CONSTRAINT "FK_19dc30781495a0e226a8bbc0b09" FOREIGN KEY ("permission") REFERENCES "permission"("name") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );

    await queryRunner.query(
      `CREATE TABLE "team_user_integration" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "team_id" uuid NOT NULL, "user_integration_id" uuid NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_59bbb501ab8d0f389aef5d40074" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_ddb7fccc821fdc53e80083ac42" ON "team_user_integration"  ("user_integration_id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_d8cc1217fbc519b2622de8e1dd" ON "team_user_integration"  ("team_id", "user_integration_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "team_user_integration" ADD CONSTRAINT "FK_6d98e7820857f89bed60afa0143" FOREIGN KEY ("team_id") REFERENCES "team"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "team_user_integration" ADD CONSTRAINT "FK_ddb7fccc821fdc53e80083ac424" FOREIGN KEY ("user_integration_id") REFERENCES "user_integration"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    await queryRunner.query(
      `INSERT INTO "permission" ("name") VALUES ('teamGrant.readMany'), ('teamGrant.updateMany'),
       ('teamUserIntegration.createOne'), ('teamUserIntegration.readMany'), ('teamUserIntegration.deleteOne')`,
    );

    // An Admins team in every organization, holding `*`
    const organizations: { id: string; owner_user_id: string }[] =
      await queryRunner.query(
        `SELECT "id", "owner_user_id" FROM "organization"`,
      );
    for (const organization of organizations) {
      const [admins] = await queryRunner.query(
        `INSERT INTO "team" ("organization_id", "name", "is_default")
         VALUES ($1, 'Admins', false) RETURNING "id"`,
        [organization.id],
      );
      await queryRunner.query(
        `INSERT INTO "team_grant" ("team_id", "permission") VALUES ($1, '*')`,
        [admins.id],
      );
      await queryRunner.query(
        `INSERT INTO "team_user" ("organization_id", "team_id", "user_id")
         SELECT DISTINCT $1::uuid, $2::uuid, "user_id" FROM (
           SELECT "user_id" FROM "grant"
           WHERE "permission" = '*' AND "organization_id" = $1
           UNION
           SELECT "grant"."user_id" FROM "grant"
           JOIN "team" ON "team"."id" = "grant"."team_id"
           WHERE "grant"."permission" = '*' AND "team"."organization_id" = $1
           UNION
           SELECT $3::uuid
         ) AS "admins"
         ON CONFLICT DO NOTHING`,
        [organization.id, admins.id, organization.owner_user_id],
      );
    }

    // Main teams: use Yew Search for yourself
    await queryRunner.query(
      `INSERT INTO "team_grant" ("team_id", "permission")
       SELECT "team"."id", "permission"."name"
       FROM "team" JOIN "permission" ON "permission"."name" = ANY($1)
       WHERE "team"."is_default"`,
      [MEMBER_PERMISSIONS],
    );

    // A grant someone held on a team becomes the team's
    await queryRunner.query(
      `INSERT INTO "team_grant" ("team_id", "permission")
       SELECT DISTINCT "team_id", "permission" FROM "grant"
       WHERE "team_id" IS NOT NULL
         AND "permission" NOT IN ('grant.readMany', 'grant.updateMany')
       ON CONFLICT DO NOTHING`,
    );

    await queryRunner.query(`DROP TABLE "grant"`);
    await queryRunner.query(
      `DELETE FROM "permission" WHERE "name" IN ('grant.readMany', 'grant.updateMany')`,
    );
  }

  // Back to grants on people: everyone on a team gets the team's permissions
  // there as their own, and the Admins teams go
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO "permission" ("name") VALUES ('grant.readMany'), ('grant.updateMany')`,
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

    // `*` from any team becomes `*` on the organization; everything else
    // stays on its team
    await queryRunner.query(
      `INSERT INTO "grant" ("user_id", "organization_id", "permission")
       SELECT DISTINCT "team_user"."user_id", "team_user"."organization_id", '*'
       FROM "team_grant" JOIN "team_user" ON "team_user"."team_id" = "team_grant"."team_id"
       WHERE "team_grant"."permission" = '*'`,
    );
    await queryRunner.query(
      `INSERT INTO "grant" ("user_id", "team_id", "permission")
       SELECT "team_user"."user_id", "team_grant"."team_id",
         REPLACE("team_grant"."permission", 'teamGrant.', 'grant.')
       FROM "team_grant" JOIN "team_user" ON "team_user"."team_id" = "team_grant"."team_id"
       WHERE "team_grant"."permission" <> '*'
         AND "team_grant"."permission" NOT LIKE 'teamUserIntegration.%'`,
    );

    await queryRunner.query(
      `DELETE FROM "team" WHERE "name" = 'Admins' AND NOT "is_default"`,
    );
    await queryRunner.query(`DROP TABLE "team_grant"`);
    await queryRunner.query(`DROP TABLE "team_user_integration"`);
    await queryRunner.query(
      `DELETE FROM "permission" WHERE "name" IN ('teamGrant.readMany', 'teamGrant.updateMany', 'teamUserIntegration.createOne', 'teamUserIntegration.readMany', 'teamUserIntegration.deleteOne')`,
    );
  }
}
