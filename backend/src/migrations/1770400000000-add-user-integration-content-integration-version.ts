import { MigrationInterface, QueryRunner } from 'typeorm';

// Adds integrationVersion to user_integration_content, so a row records
// which version of the integration (IntegrationManifest.version) produced
// it. Lets a future migration target only rows produced by a specific
// integration version if that integration's output shape changes. Existing
// rows get NULL - meaning "produced before this feature existed" - and are
// not backfilled.
//
// This migration is now a no-op. Both things it originally did are already
// covered by InitialSchema1700000000000, generated from the current
// entities: the integrationVersion column (already on
// UserIntegrationContentEntity) and an index on
// (integrationDomain, integrationVersion) - see
// IDX_20e67fe5da36b8cf9fff04f8d5 in that migration. Kept as a file (rather
// than deleted) so its timestamp/name stays in the applied-migrations
// history for anyone who already ran an earlier version of this file
// against a real database.
export class AddUserIntegrationContentIntegrationVersion1770400000000
  implements MigrationInterface
{
  public async up(_queryRunner: QueryRunner): Promise<void> {}

  public async down(_queryRunner: QueryRunner): Promise<void> {}
}
