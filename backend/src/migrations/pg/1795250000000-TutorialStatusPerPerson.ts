import { MigrationInterface, QueryRunner } from 'typeorm';

// Tutorial progress is per person again, not per organization: the tutorial
// is the same in every organization, so finishing or skipping it once is
// enough. OneOrganizationPerRequest1795230000000 put it in organizations,
// which showed it again in each one, and left the frontend asking for it
// before it knew which organization it was in.
//
// Someone with a row in several organizations keeps one: the furthest along
// (completed, then skipped, then in progress), then the latest.
export class TutorialStatusPerPerson1795250000000 implements MigrationInterface {
  name = 'TutorialStatusPerPerson1795250000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "tutorial_status" WHERE id IN (
         SELECT id FROM (
           SELECT id, ROW_NUMBER() OVER (
             PARTITION BY user_id, tutorial_name
             ORDER BY CASE status
                        WHEN 'completed' THEN 0
                        WHEN 'skipped' THEN 1
                        ELSE 2
                      END,
                      updated_at DESC, id
           ) AS rank
           FROM "tutorial_status"
         ) ranked
         WHERE ranked.rank > 1
       )`,
    );

    await queryRunner.query(
      `DROP INDEX "UQ_tutorial_status_user_id_organization_id_tutorial_name"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tutorial_status" DROP CONSTRAINT "FK_tutorial_status_organization_id"`,
    );
    await queryRunner.query(`DROP INDEX "IDX_tutorial_status_organization_id"`);
    await queryRunner.query(
      `ALTER TABLE "tutorial_status" DROP COLUMN "organization_id"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_tutorial_status_user_id_tutorial_name" ON "tutorial_status" ("user_id", "tutorial_name")`,
    );
  }

  // Back in organizations: each row goes to its owner's home organization,
  // the one they joined first, as OneOrganizationPerRequest chose it
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "UQ_tutorial_status_user_id_tutorial_name"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tutorial_status" ADD "organization_id" uuid`,
    );
    await queryRunner.query(
      `UPDATE "tutorial_status" SET "organization_id" = (
         SELECT organization_user.organization_id
         FROM organization_user
         JOIN organization ON organization.id = organization_user.organization_id
         WHERE organization_user.user_id = tutorial_status.user_id
         ORDER BY organization_user.created_at, organization.is_default DESC,
                  organization.created_at, organization.id
         LIMIT 1)`,
    );
    // Someone in no organization has nowhere for their progress to go
    await queryRunner.query(
      `DELETE FROM "tutorial_status" WHERE "organization_id" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "tutorial_status" ALTER COLUMN "organization_id" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "tutorial_status" ADD CONSTRAINT "FK_tutorial_status_organization_id" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_tutorial_status_organization_id" ON "tutorial_status" ("organization_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_tutorial_status_user_id_organization_id_tutorial_name" ON "tutorial_status" ("user_id", "organization_id", "tutorial_name")`,
    );
  }
}
