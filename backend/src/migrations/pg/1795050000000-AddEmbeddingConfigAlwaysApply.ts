import { MigrationInterface, QueryRunner } from 'typeorm';

// Adds embedding_config.always_apply: when true, the config is attached
// automatically to every integration the user adds from then on (see
// UserIntegrationService.createOne). Future only - the default of false
// leaves every existing config, and every existing attachment, as it was.
export class AddEmbeddingConfigAlwaysApply1795050000000 implements MigrationInterface {
  name = 'AddEmbeddingConfigAlwaysApply1795050000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "embedding_config" ADD "always_apply" boolean NOT NULL DEFAULT false`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "embedding_config" DROP COLUMN "always_apply"`,
    );
  }
}
