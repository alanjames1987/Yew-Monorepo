import { MigrationInterface, QueryRunner } from 'typeorm';

// Purges the retired `experiment-wikipedia-ingestion` integration (Trello
// card SQ7WOAk0). The integration itself was a test/experiment and its code
// has been deleted; this removes the data it left behind. There is no
// Integration catalog table - the integration is identified only by the
// literal `integration_domain` string stored directly on the data rows
// (see UserIntegration/UserIntegrationContent), so every DELETE filters on
// that string and the migration is self-contained and idempotent.
//
// A full `DELETE` (not a soft-delete via `deleted_at`) is intentional and
// matches the ticket: purge, not hide. Order matters - every FK in the
// schema is `ON DELETE NO ACTION` (nothing cascades), and
// user_integration_embedding_config.user_integration_id ->
// user_integration(id) would block deleting the parent rows while a child
// exists, so children are deleted before the parent. The OpenSearch mirror
// of this content (content index, content-chunks index, and the vector
// embedding_chunks_* indices) is purged separately by the OpenSearch
// migration of the same name - a Postgres migration can't reach it.
export class PurgeExperimentWikipediaIngestion1794600000000
  implements MigrationInterface
{
  name = 'PurgeExperimentWikipediaIngestion1794600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Embedding-config attachments. No integration_domain column of its
    //    own, so it's targeted by joining through the parent - and it must
    //    go first, since its FK to user_integration is ON DELETE NO ACTION
    //    and would otherwise block step 3.
    await queryRunner.query(
      `DELETE FROM "user_integration_embedding_config"
       WHERE "user_integration_id" IN (
         SELECT "id" FROM "user_integration"
         WHERE "integration_domain" = 'experiment-wikipedia-ingestion'
       )`,
    );

    // 2. Ingested content rows (carry integration_domain directly).
    await queryRunner.query(
      `DELETE FROM "user_integration_content"
       WHERE "integration_domain" = 'experiment-wikipedia-ingestion'`,
    );

    // 3. The root user_integration rows.
    await queryRunner.query(
      `DELETE FROM "user_integration"
       WHERE "integration_domain" = 'experiment-wikipedia-ingestion'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Irreversible: the purged rows are gone and cannot be reconstructed.
    // A no-op down() is consistent with the repo's forward-only data
    // migrations (the deleted integration's code no longer exists to
    // re-ingest anything either). Intentionally references queryRunner so
    // the signature matches the house style without an unused-var lint.
    void queryRunner;
  }
}
