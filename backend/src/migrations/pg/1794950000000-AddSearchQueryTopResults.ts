import { MigrationInterface, QueryRunner } from 'typeorm';

// Adds a `top_results` jsonb column to search_query holding the first (up to)
// 10 results a search returned, in rank order, so results can be reprocessed
// or correlated later without re-running the search (Trello ddB2QGJ2).
// Nullable - historical rows have no captured results and stay null.
export class AddSearchQueryTopResults1794950000000
  implements MigrationInterface
{
  name = 'AddSearchQueryTopResults1794950000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "search_query" ADD "top_results" jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "search_query" DROP COLUMN "top_results"`,
    );
  }
}
