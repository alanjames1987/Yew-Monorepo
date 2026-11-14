import { MigrationInterface, QueryRunner } from 'typeorm';

// Adds candidate_limit to rerank_config - how many top fused search results
// get fed into the reranker (the "input window", distinct from top_n which is
// the output count). Admin-tunable per config; the application enforces a hard
// 1000 ceiling. Defaults to 200. See src/common/llm/build-reranker.ts.
export class AddRerankConfigCandidateLimit1794830000000
  implements MigrationInterface
{
  name = 'AddRerankConfigCandidateLimit1794830000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "rerank_config" ADD "candidate_limit" integer NOT NULL DEFAULT 200`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "rerank_config" DROP COLUMN "candidate_limit"`,
    );
  }
}
