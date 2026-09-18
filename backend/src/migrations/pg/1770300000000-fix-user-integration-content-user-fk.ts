import { MigrationInterface, QueryRunner } from 'typeorm';

// This migration is now a no-op against a fresh database. It originally
// existed to fix a historically-malformed FK on user_integration_content
// (created via an earlier synchronize(), which had drifted to point at
// the wrong table). InitialSchema1700000000000 creates this exact
// constraint correctly from the start (same name -
// FK_f79c86ec99c5837221795c1c121 - same definition:
// user_integration_content.user_id -> user.id), so this migration's
// original DROP+ADD was pure churn on a fresh install, and its down()
// unconditionally dropping the constraint (no IF EXISTS, since it can't
// "restore" a malformed definition it never captured) broke
// InitialSchema's own down() when reverting a full chain end-to-end -
// confirmed by hitting exactly that failure while testing this migration
// set. Kept as a file (rather than deleted) so its timestamp/name stays
// in the applied-migrations history for anyone who already ran an
// earlier version of it against a real, historically-drifted database.
export class FixUserIntegrationContentUserFk1770300000000
  implements MigrationInterface
{
  public async up(_queryRunner: QueryRunner): Promise<void> {}

  public async down(_queryRunner: QueryRunner): Promise<void> {}
}
