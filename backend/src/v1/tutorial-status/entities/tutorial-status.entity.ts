import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

export enum TutorialProgressStatus {
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
  SKIPPED = 'skipped',
}

// Tracks whether a user has seen/finished a given frontend tutorial (see
// frontend/src/lib/tutorial/). One row per (user, tutorial) - not an
// append-only log. No separate completedAt column: when status is
// 'completed', updatedAt IS the completion time.
@Entity('tutorial_status')
@Index(['userId', 'tutorialName'], { unique: true })
export class TutorialStatusEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({ type: 'uuid' })
  @Index()
  public userId: string;

  // Matches the frontend TutorialRegistry key (e.g. "firstTimeSetup"), not
  // a foreign key - tutorial content lives in the frontend registry today.
  @Column({ type: 'varchar', length: 255 })
  public tutorialName: string;

  // Matches TutorialStep.id. Written on every next()/back(), not just at
  // the end, so this is the exact current position even though v1 of the
  // frontend doesn't resume mid-tutorial from it yet.
  @Column({ type: 'varchar', length: 255, nullable: true })
  public lastStep: string | null;

  @Column({
    type: 'enum',
    enum: TutorialProgressStatus,
    default: TutorialProgressStatus.IN_PROGRESS,
  })
  public status: TutorialProgressStatus;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;
}
