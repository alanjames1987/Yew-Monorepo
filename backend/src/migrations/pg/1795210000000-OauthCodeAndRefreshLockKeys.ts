import { MigrationInterface, QueryRunner } from 'typeorm';

// oauth_code and oauth_refresh_lock came over from Redis
// (1795070000000-AddSessionLockAndOauthCode) without the foreign keys every
// other OAuth table has. Same rule as those: NO ACTION, since rows are soft
// deleted, not cascaded. Both hold short-lived rows (a code for minutes, a
// lock while a refresh runs), so any that point at nothing are dropped first.
export class OauthCodeAndRefreshLockKeys1795210000000 implements MigrationInterface {
  name = 'OauthCodeAndRefreshLockKeys1795210000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "oauth_code" code WHERE NOT EXISTS (SELECT 1 FROM "user" u WHERE u.id = code.user_id)
         OR NOT EXISTS (SELECT 1 FROM "oauth_client" c WHERE c.id = code.oauth_client_id)
         OR NOT EXISTS (SELECT 1 FROM "oauth_consent" c WHERE c.id = code.oauth_consent_id)`,
    );
    await queryRunner.query(
      `DELETE FROM "oauth_refresh_lock" lock WHERE NOT EXISTS (SELECT 1 FROM "user_integration" ui WHERE ui.id = lock.user_integration_id)`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_code" ADD CONSTRAINT "FK_oauth_code_user_id" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_code" ADD CONSTRAINT "FK_oauth_code_oauth_client_id" FOREIGN KEY ("oauth_client_id") REFERENCES "oauth_client"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_code" ADD CONSTRAINT "FK_oauth_code_oauth_consent_id" FOREIGN KEY ("oauth_consent_id") REFERENCES "oauth_consent"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_refresh_lock" ADD CONSTRAINT "FK_oauth_refresh_lock_user_integration_id" FOREIGN KEY ("user_integration_id") REFERENCES "user_integration"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "oauth_refresh_lock" DROP CONSTRAINT "FK_oauth_refresh_lock_user_integration_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_code" DROP CONSTRAINT "FK_oauth_code_oauth_consent_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_code" DROP CONSTRAINT "FK_oauth_code_oauth_client_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_code" DROP CONSTRAINT "FK_oauth_code_user_id"`,
    );
  }
}
