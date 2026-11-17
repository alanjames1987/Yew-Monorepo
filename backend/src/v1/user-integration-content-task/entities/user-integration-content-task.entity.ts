import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

// Lifecycle states a mirrored task moves through. `queued`/`active` are the
// "live" states (the task is still in the Bull queue); `completed`/`failed` are
// terminal; `stalled` is a reconciliation outcome for a row that was left
// `active` because its worker died before emitting a terminal event (Bull purges
// finished jobs via removeOnComplete, so a missed terminal event can't be
// re-derived from the queue - see task-mirror.service.ts).
export type UserIntegrationContentTaskStatus =
  | 'queued'
  | 'active'
  | 'completed'
  | 'failed'
  | 'stalled';

export const USER_INTEGRATION_CONTENT_TASK_LIVE_STATUSES: UserIntegrationContentTaskStatus[] =
  ['queued', 'active'];

// A Postgres mirror of a Bull `task-runner` job (Trello dHtQD5aE / Sfpc5Ixk).
// Bull/Redis holds the real task and purges it the instant it finishes; this
// table is a durable, queryable copy so the API can show both what's queued now
// and what ran historically, scoped per user, WITHOUT reading Redis - the same
// relationship user_session has with its Redis session. Written only by
// TaskMirrorService off Bull lifecycle events; the API is read-only.
@Entity('user_integration_content_task')
@Index(['userId', 'status'])
@Index(['userId', 'createdAt'])
@Index(['bullJobId'])
export class UserIntegrationContentTaskEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({ type: 'uuid' })
  @Index()
  public userId: string;

  @Column({ type: 'uuid', nullable: true })
  public userIntegrationId: string | null;

  @Column({ type: 'varchar', length: 255 })
  public integrationDomain: string;

  // The BaseTask.type (e.g. 'start', integration-specific types). Not unique.
  @Column({ type: 'varchar', length: 255 })
  public taskType: string;

  // Bull's content-derived job id, used to correlate lifecycle events back to
  // this row. Reused across cron cycles, so correlation always targets the
  // latest NON-terminal row for a given bullJobId (see UserIntegrationContentTaskService).
  @Column({ type: 'varchar', length: 255, nullable: true })
  public bullJobId: string | null;

  @Column({ type: 'varchar', length: 32 })
  public status: UserIntegrationContentTaskStatus;

  // Redacted copy of the Bull job.data - credentials/config/syncState are
  // stripped before persisting (see TaskMirrorService.toInput). Display only.
  @Column({ type: 'jsonb', default: {} })
  public payload: Record<string, any>;

  @Column({ type: 'int', nullable: true })
  public outputCount: number | null;

  @Column({ type: 'int', nullable: true })
  public followUpTaskCount: number | null;

  @Column({ type: 'int', nullable: true })
  public attemptsMade: number | null;

  @Column({ type: 'text', nullable: true })
  public error: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  public queuedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  public startedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  public finishedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;
}
