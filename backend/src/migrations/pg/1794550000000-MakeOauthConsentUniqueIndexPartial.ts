import { MigrationInterface, QueryRunner } from 'typeorm';

// Fixes a real production bug (Trello card qEtK0YAJ): revoking an OAuth
// consent only soft-deletes the row (OauthConsentService.deleteOne), but
// the original unique index on (user_id, oauth_client_id) covered every
// row regardless of deleted_at, so the still-present soft-deleted row's
// index entry collided with the INSERT from re-approving the same client
// later - OauthConsentService.createOne does a blind insert with no
// existing-row check, so that collision surfaced as an unhandled
// QueryFailedError (500). Same partial-index pattern already used for
// user.email and user_integration_embedding_config - scoping the
// uniqueness constraint to non-deleted rows only.
export class MakeOauthConsentUniqueIndexPartial1794550000000
  implements MigrationInterface
{
  name = 'MakeOauthConsentUniqueIndexPartial1794550000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_oauth_consent_user_id_oauth_client_id"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_oauth_consent_user_id_oauth_client_id" ON "oauth_consent" ("user_id", "oauth_client_id") WHERE "deleted_at" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_oauth_consent_user_id_oauth_client_id"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_oauth_consent_user_id_oauth_client_id" ON "oauth_consent" ("user_id", "oauth_client_id")`,
    );
  }
}
