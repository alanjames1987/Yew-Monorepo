import { MigrationInterface, QueryRunner } from 'typeorm';

// This migration is now a no-op. Everything it originally added -
// userId (denormalized from the owning user_integration), chunkSize,
// chunkOverlap, updatedAt, deletedAt, and the soft-delete-aware unique
// index on (userIntegrationId, embeddingConfigId) - is already part of
// UserIntegrationEmbeddingConfigEntity, so InitialSchema1700000000000
// already creates all of it. The original version of this file also
// referenced snake_case column names (user_id, chunk_size, chunk_overlap,
// updated_at, deleted_at) that never existed here - this project's plain
// @Column() fields are camelCase, matching TypeORM's actual default
// naming with no custom naming strategy configured; only the explicit
// @JoinColumn-named relation columns (user_integration_id,
// embedding_config_id) are snake_case. Running the original version
// against a real schema would have silently added dead duplicate columns
// and left the "soft-delete-aware" unique index watching a phantom
// deleted_at column the app never writes to - defeating its entire
// purpose. Kept as a file (rather than deleted) so its timestamp/name
// stays in the applied-migrations history for anyone who already ran an
// earlier version of it against a real database.
export class ExtendUserIntegrationEmbeddingConfig1770600000000
  implements MigrationInterface
{
  public async up(_queryRunner: QueryRunner): Promise<void> {}

  public async down(_queryRunner: QueryRunner): Promise<void> {}
}
