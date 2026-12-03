import { MigrationInterface, QueryRunner } from 'typeorm';

// Every organization has exactly one owner, who must be a member (Trello
// KN5RHk0D).
//
// Existing organizations get their oldest member holding `*` on the
// organization, or failing that their oldest member. An organization with no
// members can't have an owner, so the migration stops and names it rather
// than guessing.
export class AddOrganizationOwner1795120000000 implements MigrationInterface {
  name = 'AddOrganizationOwner1795120000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "organization" ADD "owner_user_id" uuid`,
    );

    await queryRunner.query(`
      UPDATE "organization" SET "owner_user_id" = (
        SELECT "organization_user"."user_id"
        FROM "organization_user"
        LEFT JOIN "grant"
          ON "grant"."user_id" = "organization_user"."user_id"
          AND "grant"."organization_id" = "organization_user"."organization_id"
          AND "grant"."permission" = '*'
        WHERE "organization_user"."organization_id" = "organization"."id"
        ORDER BY ("grant"."id" IS NULL), "organization_user"."created_at", "organization_user"."id"
        LIMIT 1
      )
    `);

    const ownerless: { id: string; name: string }[] = await queryRunner.query(
      `SELECT "id", "name" FROM "organization" WHERE "owner_user_id" IS NULL`,
    );
    if (ownerless.length > 0) {
      throw new Error(
        `These organizations have no members, so no owner can be chosen: ${ownerless
          .map((organization) => `${organization.name} (${organization.id})`)
          .join(
            ', ',
          )}. Add a member or delete them, then run the migration again.`,
      );
    }

    await queryRunner.query(
      `ALTER TABLE "organization" ALTER COLUMN "owner_user_id" SET NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_046d51ce4adb4d92dcc1791cab" ON "organization"  ("owner_user_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "organization" ADD CONSTRAINT "FK_b8542a382f653cce1ddafebfd5c" FOREIGN KEY ("id", "owner_user_id") REFERENCES "organization_user"("organization_id","user_id") ON DELETE RESTRICT ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "organization" DROP CONSTRAINT "FK_b8542a382f653cce1ddafebfd5c"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_046d51ce4adb4d92dcc1791cab"`,
    );
    await queryRunner.query(
      `ALTER TABLE "organization" DROP COLUMN "owner_user_id"`,
    );
  }
}
