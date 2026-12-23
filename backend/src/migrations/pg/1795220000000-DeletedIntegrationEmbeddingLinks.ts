import { MigrationInterface, QueryRunner } from 'typeorm';

// Deleting an integration now also soft-deletes its embedding config links
// (UserIntegrationService.deleteOne). This catches up the links of
// integrations deleted before that, giving them the integration's own
// deleted_at.
export class DeletedIntegrationEmbeddingLinks1795220000000 implements MigrationInterface {
  name = 'DeletedIntegrationEmbeddingLinks1795220000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "user_integration_embedding_config" link
       SET deleted_at = ui.deleted_at
       FROM "user_integration" ui
       WHERE ui.id = link.user_integration_id
         AND ui.deleted_at IS NOT NULL
         AND link.deleted_at IS NULL`,
    );
  }

  public async down(): Promise<void> {
    // Nothing to undo: these links belong to deleted integrations
  }
}
