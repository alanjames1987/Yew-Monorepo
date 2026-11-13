import { MigrationInterface, QueryRunner } from 'typeorm';

// Flattens the JSONB `config` and `credentials` blobs on the three config
// tables (agent_config, rag_config, embedding_config) into real typed
// columns (Trello enMijWeT). The shape of these blobs is fixed across every
// row (a known key superset: config = {model, baseUrl?}, plus embedding's
// {chunkSize?, chunkOverlap?}; credentials = {apiKey?}), so they belong in
// columns. `provider`, `name`, `prompt`, `max_steps`, `dimension` were
// already columns. `similarity` is intentionally NOT migrated to a column -
// it was never set by any caller and always resolved to 'cosine', so it
// moves to a code constant (see embedding-config.service.ts).
//
// Each table: add the new columns nullable, backfill from the JSONB, make
// `model` NOT NULL (every existing row has config.model), then drop the two
// JSONB columns. `api_key` holds a secret and is redacted out of API
// responses in the service mappers (see *.service.ts toXConfig()).
export class FlattenConfigTables1794700000000 implements MigrationInterface {
  name = 'FlattenConfigTables1794700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // --- agent_config ---
    await queryRunner.query(
      `ALTER TABLE "agent_config" ADD "model" text, ADD "base_url" text, ADD "api_key" text`,
    );
    await queryRunner.query(
      `UPDATE "agent_config" SET "model" = "config" ->> 'model', "base_url" = "config" ->> 'baseUrl', "api_key" = "credentials" ->> 'apiKey'`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_config" ALTER COLUMN "model" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_config" DROP COLUMN "config", DROP COLUMN "credentials"`,
    );

    // --- rag_config ---
    await queryRunner.query(
      `ALTER TABLE "rag_config" ADD "model" text, ADD "base_url" text, ADD "api_key" text`,
    );
    await queryRunner.query(
      `UPDATE "rag_config" SET "model" = "config" ->> 'model', "base_url" = "config" ->> 'baseUrl', "api_key" = "credentials" ->> 'apiKey'`,
    );
    await queryRunner.query(
      `ALTER TABLE "rag_config" ALTER COLUMN "model" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "rag_config" DROP COLUMN "config", DROP COLUMN "credentials"`,
    );

    // --- embedding_config (adds chunk_size / chunk_overlap; no similarity) ---
    await queryRunner.query(
      `ALTER TABLE "embedding_config" ADD "model" text, ADD "base_url" text, ADD "chunk_size" integer, ADD "chunk_overlap" integer, ADD "api_key" text`,
    );
    await queryRunner.query(
      `UPDATE "embedding_config" SET "model" = "config" ->> 'model', "base_url" = "config" ->> 'baseUrl', "chunk_size" = NULLIF("config" ->> 'chunkSize', '')::integer, "chunk_overlap" = NULLIF("config" ->> 'chunkOverlap', '')::integer, "api_key" = "credentials" ->> 'apiKey'`,
    );
    await queryRunner.query(
      `ALTER TABLE "embedding_config" ALTER COLUMN "model" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "embedding_config" DROP COLUMN "config", DROP COLUMN "credentials"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Rebuild the JSONB blobs from the flat columns. jsonb_strip_nulls drops
    // keys whose value is null, reproducing the original optional-key shape
    // (e.g. anthropic rows that never had a baseUrl). `similarity` is not
    // restored - it never existed in the data.
    // --- agent_config ---
    await queryRunner.query(
      `ALTER TABLE "agent_config" ADD "config" jsonb NOT NULL DEFAULT '{}', ADD "credentials" jsonb NOT NULL DEFAULT '{}'`,
    );
    await queryRunner.query(
      `UPDATE "agent_config" SET "config" = jsonb_strip_nulls(jsonb_build_object('model', "model", 'baseUrl', "base_url")), "credentials" = jsonb_strip_nulls(jsonb_build_object('apiKey', "api_key"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_config" DROP COLUMN "model", DROP COLUMN "base_url", DROP COLUMN "api_key"`,
    );

    // --- rag_config ---
    await queryRunner.query(
      `ALTER TABLE "rag_config" ADD "config" jsonb NOT NULL DEFAULT '{}', ADD "credentials" jsonb NOT NULL DEFAULT '{}'`,
    );
    await queryRunner.query(
      `UPDATE "rag_config" SET "config" = jsonb_strip_nulls(jsonb_build_object('model', "model", 'baseUrl', "base_url")), "credentials" = jsonb_strip_nulls(jsonb_build_object('apiKey', "api_key"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "rag_config" DROP COLUMN "model", DROP COLUMN "base_url", DROP COLUMN "api_key"`,
    );

    // --- embedding_config ---
    await queryRunner.query(
      `ALTER TABLE "embedding_config" ADD "config" jsonb NOT NULL DEFAULT '{}', ADD "credentials" jsonb NOT NULL DEFAULT '{}'`,
    );
    await queryRunner.query(
      `UPDATE "embedding_config" SET "config" = jsonb_strip_nulls(jsonb_build_object('model', "model", 'baseUrl', "base_url", 'chunkSize', "chunk_size", 'chunkOverlap', "chunk_overlap")), "credentials" = jsonb_strip_nulls(jsonb_build_object('apiKey', "api_key"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "embedding_config" DROP COLUMN "model", DROP COLUMN "base_url", DROP COLUMN "chunk_size", DROP COLUMN "chunk_overlap", DROP COLUMN "api_key"`,
    );
  }
}
