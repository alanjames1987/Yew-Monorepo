import { MigrationInterface, QueryRunner } from 'typeorm';

export class NormalizeSyncStatusReauthValue1794850000000
  implements MigrationInterface
{
  name = 'NormalizeSyncStatusReauthValue1794850000000';

  // The sync_status enum had one odd value: 'REAUTH_REQUIRED' (uppercase)
  // while active/paused/error are lowercase. Rename the enum label to
  // 'reauth_required' for consistency. RENAME VALUE updates the label in
  // place, so any existing rows carrying it move with it - no data update
  // needed.
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."user_integration_sync_status_enum" RENAME VALUE 'REAUTH_REQUIRED' TO 'reauth_required'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."user_integration_sync_status_enum" RENAME VALUE 'reauth_required' TO 'REAUTH_REQUIRED'`,
    );
  }
}
