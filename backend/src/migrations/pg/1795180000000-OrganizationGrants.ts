import { MigrationInterface, QueryRunner } from 'typeorm';

// Permissions move from teams to the organization (Trello pdbQfza6).
//
// - organization_grant replaces team_grant: one permission held by one
//   person in one organization, soft-deleted so it keeps the history
// - everyone on a team gets that team's grants in its organization, except
//   the baseline every member now holds from code (MEMBER_PERMISSIONS). So
//   from the Main teams, members keep only what's outside it: seeing
//   configs, and API keys and app connections
// - teamGrant.* becomes organizationGrant.*
// - the `.others` forms for integrations, their content and search go:
//   being on a team an integration is shared with is now how you see it
// - Admins teams (any other team holding `*`) go once their people hold `*`
//   themselves, unless something is shared with them; their invitations
//   move to the organization's Main team. Owners hold `*` from code.
//
// The lists are copied here rather than imported, so this migration keeps
// doing the same thing after they change.
const BASELINE = [
  'organization.readOne',
  'organizationUser.readMany',
  'organizationUser.readOne',
  'team.readMany',
  'team.readOne',
  'teamUser.readMany',
  'teamUser.readOne',
  'teamUserIntegration.createOne',
  'teamUserIntegration.readMany',
  'teamUserIntegration.deleteOne',
  'userSetting.readOne',
  'userSetting.updateOne',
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
  'userSession.readMany',
  'userSession.readOne',
  'userSession.deleteOne',
];

// Down only: what Main teams held before that's no longer in the baseline
const OPT_IN = [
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
  'apiKey.createOne',
  'apiKey.readMany',
  'apiKey.readOne',
  'apiKey.updateOne',
  'apiKey.deleteOne',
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

const REMOVED = [
  'teamGrant.readMany',
  'teamGrant.updateMany',
  'userIntegration.createOne.others',
  'userIntegration.readMany.others',
  'userIntegration.readOne.others',
  'userIntegration.updateOne.others',
  'userIntegration.deleteOne.others',
  'userIntegration.sync.others',
  'userIntegrationContent.readMany.others',
  'userIntegrationContent.readOne.others',
  'userIntegrationContentTask.readMany.others',
  'userIntegrationContentTask.readOne.others',
  'userIntegrationEmbeddingConfig.createOne.others',
  'userIntegrationEmbeddingConfig.readMany.others',
  'userIntegrationEmbeddingConfig.readOne.others',
  'userIntegrationEmbeddingConfig.deleteOne.others',
  'userIntegrationEmbeddingConfig.reindex.others',
  'search.results.others',
  'search.rag.others',
  'search.agent.others',
];

export class OrganizationGrants1795180000000 implements MigrationInterface {
  name = 'OrganizationGrants1795180000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "organization_grant" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "organization_id" uuid NOT NULL, "user_id" uuid NOT NULL, "permission" character varying(255) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "created_by_user_id" uuid, "deleted_at" TIMESTAMP WITH TIME ZONE, "deleted_by_user_id" uuid, CONSTRAINT "PK_7169f1a0599c676836f43f27b2d" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_68c56173443c4d09b01f268d95" ON "organization_grant"  ("user_id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_c216c7cf30bf8775afd51902bd" ON "organization_grant"  ("organization_id", "user_id", "permission") WHERE "deleted_at" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "organization_grant" ADD CONSTRAINT "FK_2c3530998b8043cc06947ffb9a5" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "organization_grant" ADD CONSTRAINT "FK_68c56173443c4d09b01f268d958" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "organization_grant" ADD CONSTRAINT "FK_76eb5a672216b12225cc61f9be0" FOREIGN KEY ("created_by_user_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "organization_grant" ADD CONSTRAINT "FK_abc0bb1a9eb872a1c64397d8793" FOREIGN KEY ("deleted_by_user_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "organization_grant" ADD CONSTRAINT "FK_59ebc099f91c22170c859872fb8" FOREIGN KEY ("permission") REFERENCES "permission"("name") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );

    await queryRunner.query(
      `INSERT INTO "permission" ("name") VALUES ('organizationGrant.readMany'), ('organizationGrant.updateMany')`,
    );

    // Each team's grants, for everyone on it
    await queryRunner.query(
      `INSERT INTO "organization_grant" ("organization_id", "user_id", "permission")
       SELECT DISTINCT "team"."organization_id", "team_user"."user_id",
         REPLACE("team_grant"."permission", 'teamGrant.', 'organizationGrant.')
       FROM "team_grant"
       JOIN "team" ON "team"."id" = "team_grant"."team_id"
       JOIN "team_user" ON "team_user"."team_id" = "team_grant"."team_id"
       WHERE "team_grant"."permission" <> ALL($1)
         AND ("team_grant"."permission" LIKE 'teamGrant.%'
           OR "team_grant"."permission" <> ALL($2))`,
      [BASELINE, REMOVED],
    );

    // Admins teams: their invitations move to Main, then they go
    const admins = `SELECT "team"."id" FROM "team"
      WHERE NOT "team"."is_default"
        AND EXISTS (SELECT 1 FROM "team_grant"
          WHERE "team_grant"."team_id" = "team"."id" AND "team_grant"."permission" = '*')
        AND NOT EXISTS (SELECT 1 FROM "team_user_integration"
          WHERE "team_user_integration"."team_id" = "team"."id")`;
    await queryRunner.query(
      `UPDATE "invitation" SET "team_id" = "main"."id"
       FROM "team" "main"
       WHERE "main"."organization_id" = "invitation"."organization_id"
         AND "main"."is_default"
         AND "invitation"."team_id" IN (${admins})`,
    );
    await queryRunner.query(`DELETE FROM "team" WHERE "id" IN (${admins})`);

    await queryRunner.query(`DROP TABLE "team_grant"`);
    await queryRunner.query(`DELETE FROM "permission" WHERE "name" = ANY($1)`, [
      REMOVED,
    ]);
  }

  // Back to grants on teams: each organization gets an Admins team for
  // everyone holding `*` (and its owner), Main gets what it held before (the
  // baseline and OPT_IN), and other grants go, since a person's grant can't
  // be put back on one team
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO "permission" ("name") SELECT unnest($1::varchar[])`,
      [REMOVED],
    );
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
      `INSERT INTO "team_grant" ("team_id", "permission")
       SELECT "team"."id", unnest($1::varchar[]) FROM "team" WHERE "team"."is_default"`,
      [[...BASELINE, ...OPT_IN]],
    );
    const organizations: { id: string; owner_user_id: string }[] =
      await queryRunner.query(
        `SELECT "id", "owner_user_id" FROM "organization"`,
      );
    for (const organization of organizations) {
      const [team] = await queryRunner.query(
        `INSERT INTO "team" ("organization_id", "name", "is_default")
         VALUES ($1, 'Admins', false) RETURNING "id"`,
        [organization.id],
      );
      await queryRunner.query(
        `INSERT INTO "team_grant" ("team_id", "permission") VALUES ($1, '*')`,
        [team.id],
      );
      await queryRunner.query(
        `INSERT INTO "team_user" ("organization_id", "team_id", "user_id")
         SELECT DISTINCT $1::uuid, $2::uuid, "user_id" FROM (
           SELECT "user_id" FROM "organization_grant"
           WHERE "organization_id" = $1 AND "permission" = '*' AND "deleted_at" IS NULL
           UNION SELECT $3::uuid
         ) AS "admins"`,
        [organization.id, team.id, organization.owner_user_id],
      );
    }

    await queryRunner.query(`DROP TABLE "organization_grant"`);
    await queryRunner.query(
      `DELETE FROM "permission" WHERE "name" IN ('organizationGrant.readMany', 'organizationGrant.updateMany')`,
    );
  }
}
