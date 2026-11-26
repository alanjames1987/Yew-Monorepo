import { MigrationInterface, QueryRunner } from 'typeorm';

// Records where each search came from (req.ip), so a server searching on
// its visitors' behalf with one API key (answers.yewsearch.com) can still
// tell visitors apart. Nullable: rows from before this have no address.
export class AddSearchQueryIpAddress1795030000000
  implements MigrationInterface
{
  name = 'AddSearchQueryIpAddress1795030000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "search_query" ADD "ip_address" character varying(255)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "search_query" DROP COLUMN "ip_address"`,
    );
  }
}
