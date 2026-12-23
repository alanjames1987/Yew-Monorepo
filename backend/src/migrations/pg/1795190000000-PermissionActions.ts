import { MigrationInterface, QueryRunner } from 'typeorm';

// A permission names the action, not how many rows it touches (Trello
// DEKKnFvr): readOne and readMany become read, createOne create, updateOne
// and updateMany update, deleteOne delete. Being able to read one row means
// being able to find it in a list, so the two were never really apart.
//
// Grants carry over: whoever held either old permission holds the new one.
// Where someone held both, one grant is kept and the other removed, since
// only one active grant of a permission is allowed per person and
// organization.

// Every permission renamed, as it was. Written out rather than imported:
// the list in permission.list.ts moves on, this migration doesn't.
const OLD_PERMISSIONS = [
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
  'organizationGrant.readMany',
  'organizationGrant.updateMany',
  'teamUserIntegration.createOne',
  'teamUserIntegration.readMany',
  'teamUserIntegration.deleteOne',
  'invitation.createOne',
  'invitation.createOne.others',
  'invitation.readMany',
  'invitation.readMany.others',
  'invitation.readOne',
  'invitation.readOne.others',
  'invitation.deleteOne',
  'invitation.deleteOne.others',
  'userSetting.readOne',
  'userSetting.readOne.others',
  'userSetting.updateOne',
  'userSetting.updateOne.others',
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
  'userIntegration.readMany',
  'userIntegration.readOne',
  'userIntegration.updateOne',
  'userIntegration.deleteOne',
  'userIntegrationContent.readMany',
  'userIntegrationContent.readOne',
  'userIntegrationContentTask.readMany',
  'userIntegrationContentTask.readOne',
  'userIntegrationEmbeddingConfig.createOne',
  'userIntegrationEmbeddingConfig.readMany',
  'userIntegrationEmbeddingConfig.readOne',
  'userIntegrationEmbeddingConfig.deleteOne',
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

function renamed(permission: string): string {
  return permission.replace(
    /\.(create|read|update|delete)(One|Many)(\.|$)/,
    '.$1$3',
  );
}

export class PermissionActions1795190000000 implements MigrationInterface {
  name = 'PermissionActions1795190000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const olds = OLD_PERMISSIONS;
    const news = olds.map(renamed);

    await queryRunner.query(
      `INSERT INTO "permission" ("name")
       SELECT DISTINCT unnest($1::varchar[])
       ON CONFLICT DO NOTHING`,
      [news],
    );

    // Someone holding both readOne and readMany keeps the older grant
    await queryRunner.query(
      `DELETE FROM "organization_grant" WHERE "id" IN (
         SELECT "id" FROM (
           SELECT "organization_grant"."id",
                  ROW_NUMBER() OVER (
                    PARTITION BY "organization_id", "user_id", "renamed"."new"
                    ORDER BY "created_at", "organization_grant"."id"
                  ) AS "position"
           FROM "organization_grant"
           JOIN unnest($1::varchar[], $2::varchar[]) AS "renamed"("old", "new")
             ON "renamed"."old" = "organization_grant"."permission"
           WHERE "deleted_at" IS NULL
         ) AS "ranked"
         WHERE "position" > 1
       )`,
      [olds, news],
    );

    // Revoked grants are history: they're renamed too, and may repeat
    await queryRunner.query(
      `UPDATE "organization_grant" SET "permission" = "renamed"."new"
       FROM unnest($1::varchar[], $2::varchar[]) AS "renamed"("old", "new")
       WHERE "organization_grant"."permission" = "renamed"."old"`,
      [olds, news],
    );

    await queryRunner.query(`DELETE FROM "permission" WHERE "name" = ANY($1)`, [
      olds,
    ]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const olds = OLD_PERMISSIONS;
    const news = olds.map(renamed);

    await queryRunner.query(
      `INSERT INTO "permission" ("name") SELECT unnest($1::varchar[])`,
      [olds],
    );

    // Each grant goes back to the first old permission its name came from,
    // in list order...
    await queryRunner.query(
      `UPDATE "organization_grant" SET "permission" = "first"."old"
       FROM (
         SELECT DISTINCT ON ("new") "new", "old"
         FROM unnest($1::varchar[], $2::varchar[]) WITH ORDINALITY
           AS "renamed"("old", "new", "position")
         ORDER BY "new", "position"
       ) AS "first"
       WHERE "organization_grant"."permission" = "first"."new"`,
      [olds, news],
    );

    // ...and an active one gets the other old permission alongside it
    // (readOne next to readMany)
    await queryRunner.query(
      `INSERT INTO "organization_grant"
         ("organization_id", "user_id", "permission", "created_at", "created_by_user_id")
       SELECT "organization_grant"."organization_id", "organization_grant"."user_id",
              "other"."old", "organization_grant"."created_at",
              "organization_grant"."created_by_user_id"
       FROM "organization_grant"
       JOIN unnest($1::varchar[], $2::varchar[]) AS "first"("old", "new")
         ON "first"."old" = "organization_grant"."permission"
       JOIN unnest($1::varchar[], $2::varchar[]) AS "other"("old", "new")
         ON "other"."new" = "first"."new" AND "other"."old" <> "first"."old"
       WHERE "organization_grant"."deleted_at" IS NULL`,
      [olds, news],
    );

    await queryRunner.query(
      `DELETE FROM "permission" WHERE "name" = ANY($1)
         AND "name" <> ALL($2)`,
      [[...new Set(news)], olds],
    );
  }
}
