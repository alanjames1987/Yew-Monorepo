import { MigrationInterface, QueryRunner } from 'typeorm';

// Integrations and their content belong to users, not organizations (Trello
// Is7LcIGz). People join and leave organizations, or belong to several, so
// members reach each other's integrations and content through current
// membership (organization_user) instead of an organization id stored on the
// row. Drops the organization_id that MoveConfigsToOrganization1795090000000
// added to these two tables; configs keep theirs.

const TABLES = [
  // content first: nothing references its organization_id, but keep the
  // reverse of the order they were added in
  ['user_integration_content', 'IDX_67c54758c0c35450d8580d4c30'],
  ['user_integration', 'IDX_e0876a0025501524c246545227'],
] as const;

export class ReachIntegrationsThroughMembership1795100000000 implements MigrationInterface {
  name = 'ReachIntegrationsThroughMembership1795100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [table, index] of TABLES) {
      await queryRunner.query(`DROP INDEX "public"."${index}"`);
      await queryRunner.query(
        `ALTER TABLE "${table}" DROP CONSTRAINT "FK_${table}_organization_id"`,
      );
      await queryRunner.query(
        `ALTER TABLE "${table}" DROP COLUMN "organization_id"`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Everything goes back to the default organization, which
    // MoveConfigsToOrganization1795090000000 created when rows existed.
    const expressions: Record<string, string> = {
      user_integration: `(SELECT "id" FROM "organization" WHERE "is_default")`,
      user_integration_content: `(SELECT "organization_id" FROM "user_integration" WHERE "user_integration"."id" = "user_integration_content"."user_integration_id")`,
    };

    for (const [table, index] of [...TABLES].reverse()) {
      await queryRunner.query(
        `ALTER TABLE "${table}" ADD "organization_id" uuid`,
      );
      await queryRunner.query(
        `UPDATE "${table}" SET "organization_id" = ${expressions[table]}`,
      );
      await queryRunner.query(
        `ALTER TABLE "${table}" ALTER COLUMN "organization_id" SET NOT NULL`,
      );
      await queryRunner.query(
        `ALTER TABLE "${table}" ADD CONSTRAINT "FK_${table}_organization_id" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
      );
      await queryRunner.query(
        `CREATE INDEX "${index}" ON "${table}" ("organization_id")`,
      );
    }
  }
}
