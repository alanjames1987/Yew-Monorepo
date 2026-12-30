import { MigrationInterface, QueryRunner } from 'typeorm';

// One way to sign up, one way to join (Trello BKWs6MvD):
// - Every account owns at least one organization, so nobody is ever left in
//   none. Accounts that own none get their own, named after them, with its
//   Main team.
// - Invitations expire. Existing ones get a week from now, so links already
//   sent keep working.
// - Accounts are no longer made by an admin (user.create) or deleted by one
//   (user.delete.others), so those permissions go, with every grant of them
//   (history included: it names a permission that no longer exists).
const REMOVED = ['user.create', 'user.delete.others'];

export class SignUpAndInvitations1795240000000 implements MigrationInterface {
  name = 'SignUpAndInvitations1795240000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "invitation" ADD "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now() + interval '7 days'`,
    );
    await queryRunner.query(
      `ALTER TABLE "invitation" ALTER COLUMN "expires_at" DROP DEFAULT`,
    );

    const owningNone: { id: string; name: string; email: string }[] =
      await queryRunner.query(
        `SELECT u.id, u.name, u.email FROM "user" u
         WHERE u.deleted_at IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM organization o WHERE o.owner_user_id = u.id
           )
         ORDER BY u.created_at`,
      );

    for (const user of owningNone) {
      const name = user.name.trim() || user.email;
      // The owner's membership is checked when the transaction commits
      const [{ id: organizationId }] = await queryRunner.query(
        `INSERT INTO organization (name, is_default, owner_user_id)
         VALUES ($1, false, $2) RETURNING id`,
        [name, user.id],
      );
      const [{ id: teamId }] = await queryRunner.query(
        `INSERT INTO team (organization_id, name, is_default)
         VALUES ($1, 'Main', true) RETURNING id`,
        [organizationId],
      );
      await queryRunner.query(
        `INSERT INTO organization_user (organization_id, user_id) VALUES ($1, $2)`,
        [organizationId, user.id],
      );
      await queryRunner.query(
        `INSERT INTO team_user (organization_id, team_id, user_id) VALUES ($1, $2, $3)`,
        [organizationId, teamId, user.id],
      );
    }

    await queryRunner.query(
      `DELETE FROM organization_grant WHERE permission = ANY($1)`,
      [REMOVED],
    );
    await queryRunner.query(`DELETE FROM "permission" WHERE "name" = ANY($1)`, [
      REMOVED,
    ]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // The organizations made here may hold data by now, so they stay
    await queryRunner.query(
      `INSERT INTO "permission" ("name") SELECT unnest($1::varchar[])`,
      [REMOVED],
    );
    await queryRunner.query(
      `ALTER TABLE "invitation" DROP COLUMN "expires_at"`,
    );
  }
}
