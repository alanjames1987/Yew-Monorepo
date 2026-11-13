import { MigrationInterface, QueryRunner } from 'typeorm';

// Drops the per-attachment chunk overrides from the
// user_integration_embedding_config join table (Trello GsTFVTJb). These were
// optional overrides resolved by EmbeddingIndexerService
// (attachment -> embedding_config -> default), but they were never used in
// practice (0 rows populated either column) and made the attachment table
// carry payload instead of being a plain join. Chunking is now determined
// solely by the embedding_config's own chunk_size/chunk_overlap (with the
// indexer's hardcoded default as the final fallback); to vary chunking,
// create a separate embedding_config. The drop is lossless - every value
// was null.
export class DropAttachmentChunkOverrides1794750000000
  implements MigrationInterface
{
  name = 'DropAttachmentChunkOverrides1794750000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_integration_embedding_config" DROP COLUMN "chunk_size", DROP COLUMN "chunk_overlap"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_integration_embedding_config" ADD "chunk_size" integer, ADD "chunk_overlap" integer`,
    );
  }
}
