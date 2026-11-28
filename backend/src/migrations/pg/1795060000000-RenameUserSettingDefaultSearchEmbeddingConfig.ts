import { MigrationInterface, QueryRunner } from 'typeorm';

// Renames user_setting.default_embedding_config_id to
// default_search_embedding_config_id. The setting picks the embedding
// config a search uses when the request doesn't name one - it has nothing
// to do with indexing, which embedding_config.always_apply now controls,
// and the old name read as if it did. The other default_*_config_id
// columns (rag/agent/rerank/citation) are only ever used at query time, so
// they keep their names. Renames the foreign key to match.
export class RenameUserSettingDefaultSearchEmbeddingConfig1795060000000 implements MigrationInterface {
  name = 'RenameUserSettingDefaultSearchEmbeddingConfig1795060000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_setting" RENAME COLUMN "default_embedding_config_id" TO "default_search_embedding_config_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_setting" RENAME CONSTRAINT "FK_user_setting_default_embedding_config_id" TO "FK_user_setting_default_search_embedding_config_id"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_setting" RENAME CONSTRAINT "FK_user_setting_default_search_embedding_config_id" TO "FK_user_setting_default_embedding_config_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_setting" RENAME COLUMN "default_search_embedding_config_id" TO "default_embedding_config_id"`,
    );
  }
}
