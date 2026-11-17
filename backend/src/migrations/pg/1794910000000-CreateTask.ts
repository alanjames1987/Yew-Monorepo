import { MigrationInterface, QueryRunner } from 'typeorm';

// Creates the user_integration_content_task table - a durable Postgres mirror of
// Bull `task-runner` jobs
// (Trello dHtQD5aE / Sfpc5Ixk). Bull purges finished jobs (removeOnComplete), so
// this table is the only durable record of what ran; it's written by
// TaskMirrorService off Bull lifecycle events and read (userId-scoped) by the
// task API. payload is a jsonb copy of the job data with credentials/config/
// syncState stripped. user_id is a plain indexed uuid (no FK), matching the
// other v1 resources.
export class CreateTask1794910000000 implements MigrationInterface {
  name = 'CreateTask1794910000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "user_integration_content_task" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "user_integration_id" uuid, "integration_domain" character varying(255) NOT NULL, "task_type" character varying(255) NOT NULL, "bull_job_id" character varying(255), "status" character varying(32) NOT NULL, "payload" jsonb NOT NULL DEFAULT '{}', "output_count" integer, "follow_up_task_count" integer, "attempts_made" integer, "error" text, "queued_at" TIMESTAMP WITH TIME ZONE, "started_at" TIMESTAMP WITH TIME ZONE, "finished_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_task_id" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_task_user_id" ON "user_integration_content_task" ("user_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_task_user_id_status" ON "user_integration_content_task" ("user_id", "status")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_task_user_id_created_at" ON "user_integration_content_task" ("user_id", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_task_bull_job_id" ON "user_integration_content_task" ("bull_job_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_task_bull_job_id"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_task_user_id_created_at"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_task_user_id_status"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_task_user_id"`);
    await queryRunner.query(`DROP TABLE "user_integration_content_task"`);
  }
}
