import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddReauthRequiredStatus1768819168878
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    // Add reauth_required to the user_integration_sync_status_enum
    await queryRunner.query(
      `ALTER TYPE user_integration_sync_status_enum ADD VALUE 'reauth_required'`,
    );

    // Verify the enum value was added successfully
    const result = await queryRunner.query(`
      SELECT unnest(enum_range(NULL::user_integration_sync_status_enum)) AS enum_value
    `);

    const enumValues = result.map((row: any) => row.enum_value);
    if (!enumValues.includes('reauth_required')) {
      throw new Error(
        'Migration failed: reauth_required was not added to user_integration_sync_status_enum',
      );
    }

    console.log(
      `✓ Successfully added reauth_required to user_integration_sync_status_enum. Current values: ${enumValues.join(', ')}`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Note: PostgreSQL does not support removing enum values directly
    // To rollback, we would need to:
    // 1. Create a new enum without REAUTH_REQUIRED
    // 2. Alter the column to use the new enum
    // 3. Drop the old enum
    // This is complex and risky, so we'll leave it as a no-op
    // Ensure no records use REAUTH_REQUIRED before attempting rollback

    // For now, this migration is effectively irreversible
    console.warn(
      'WARNING: Rolling back reauth_required enum value is not supported. ' +
        'Ensure no user_integration records have syncStatus = reauth_required before proceeding.',
    );
  }
}
