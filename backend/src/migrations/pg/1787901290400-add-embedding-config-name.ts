import { MigrationInterface, QueryRunner } from 'typeorm';

// Adds a user-supplied display name to embedding_config, so multiple
// configs are distinguishable in a dropdown once there's more than one
// (see EmbeddingConfigEntity.name). Nullable - existing rows have no
// name until renamed; callers fall back to config.model for display.
export class AddEmbeddingConfigName1787901290400 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "embedding_config" ADD "name" character varying(255)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "embedding_config" DROP COLUMN "name"`,
    );
  }
}
