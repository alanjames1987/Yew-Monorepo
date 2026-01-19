import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration: Fix All Timestamps to Timestamptz
 *
 * Problem:
 * - TypeORM decorators (@CreateDateColumn, @UpdateDateColumn, @DeleteDateColumn)
 *   default to 'timestamp' type in PostgreSQL (NOT timezone-aware)
 * - Manually defined timestamp columns use 'timestamptz' (timezone-aware)
 * - This inconsistency causes timezone offset issues (5 hours for EST users)
 * - Date comparisons fail when mixing timestamp and timestamptz types
 *
 * Solution:
 * - Convert ALL timestamp columns to 'timestamptz' across all 5 tables
 * - Use 'AT TIME ZONE UTC' to properly convert existing data
 * - Ensures consistency: JavaScript Date objects are UTC-based
 *
 * Affected Tables:
 * 1. user (created_at, updated_at, deleted_at)
 * 2. search_query (created_at)
 * 3. user_session (created_at, updated_at)
 * 4. user_integration (created_at, updated_at, deleted_at)
 * 5. user_integration_content (created_at, updated_at, deleted_at)
 *
 * Impact:
 * - All timestamp columns will be timezone-aware (timestamptz)
 * - Existing timestamps assumed to be UTC (from JavaScript Date objects)
 * - Query performance unchanged (timestamptz is same size as timestamp)
 * - Future date comparisons will work correctly regardless of server timezone
 *
 * Safety:
 * - Uses AT TIME ZONE 'UTC' to preserve existing timestamp values
 * - Reversible via down() migration
 * - Wrapped in transaction (TypeORM default)
 */
export class FixAllTimestampsToTimestamptz1737225600000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. user table - Convert created_at, updated_at, deleted_at
    await queryRunner.query(`
      ALTER TABLE "user"
        ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
        ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC',
        ALTER COLUMN deleted_at TYPE timestamptz USING deleted_at AT TIME ZONE 'UTC';
    `);

    // 2. search_query table - Convert created_at
    await queryRunner.query(`
      ALTER TABLE search_query
        ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC';
    `);

    // 3. user_session table - Convert created_at, updated_at
    await queryRunner.query(`
      ALTER TABLE user_session
        ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
        ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC';
    `);

    // 4. user_integration table - Convert created_at, updated_at, deleted_at
    await queryRunner.query(`
      ALTER TABLE user_integration
        ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
        ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC',
        ALTER COLUMN deleted_at TYPE timestamptz USING deleted_at AT TIME ZONE 'UTC';
    `);

    // 5. user_integration_content table - Convert created_at, updated_at, deleted_at
    await queryRunner.query(`
      ALTER TABLE user_integration_content
        ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
        ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC',
        ALTER COLUMN deleted_at TYPE timestamptz USING deleted_at AT TIME ZONE 'UTC';
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Revert all changes - convert timestamptz back to timestamp
    // NOTE: This removes timezone information, so use with caution

    // 1. user table - Revert to timestamp
    await queryRunner.query(`
      ALTER TABLE "user"
        ALTER COLUMN created_at TYPE timestamp,
        ALTER COLUMN updated_at TYPE timestamp,
        ALTER COLUMN deleted_at TYPE timestamp;
    `);

    // 2. search_query table - Revert to timestamp
    await queryRunner.query(`
      ALTER TABLE search_query
        ALTER COLUMN created_at TYPE timestamp;
    `);

    // 3. user_session table - Revert to timestamp
    await queryRunner.query(`
      ALTER TABLE user_session
        ALTER COLUMN created_at TYPE timestamp,
        ALTER COLUMN updated_at TYPE timestamp;
    `);

    // 4. user_integration table - Revert to timestamp
    await queryRunner.query(`
      ALTER TABLE user_integration
        ALTER COLUMN created_at TYPE timestamp,
        ALTER COLUMN updated_at TYPE timestamp,
        ALTER COLUMN deleted_at TYPE timestamp;
    `);

    // 5. user_integration_content table - Revert to timestamp
    await queryRunner.query(`
      ALTER TABLE user_integration_content
        ALTER COLUMN created_at TYPE timestamp,
        ALTER COLUMN updated_at TYPE timestamp,
        ALTER COLUMN deleted_at TYPE timestamp;
    `);
  }
}
