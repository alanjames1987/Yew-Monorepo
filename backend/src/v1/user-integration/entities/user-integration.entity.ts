import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { UserEntity } from '../../user/entities/user.entity';

export enum UserIntegrationStatus {
  ACTIVE = 'active',
  ERROR = 'error',
  REVOKED = 'revoked',
  PENDING = 'pending',
}

export enum UserIntegrationSyncStatus {
  ACTIVE = 'active',
  PAUSED = 'paused',
  ERROR = 'error',
  REAUTH_REQUIRED = 'REAUTH_REQUIRED',
}

@Entity('user_integration')
@Index(['userId'])
@Index(['integrationId'])
// No uniqueness constraint on (userId, integrationId) - a user can have
// multiple integrations of the same domain (e.g. several crawlers pointed
// at different sites). Not partial-indexable anyway even if we wanted
// uniqueness back: see the note on the FK-backing index below.
//
// (userId, id) stays a full, non-partial unique index - it backs the
// composite FK from user_integration_content (see
// migrations/1769952000000-enforce-user-integration-content-ownership.ts).
// Postgres requires a FK's referenced unique index to be non-partial, so
// this one can't be scoped to "WHERE deleted_at IS NULL" even though it'd
// otherwise qualify.
@Index(['userId', 'id'], { unique: true })
export class UserIntegrationEntity {
  // Unique identifier for this user integration record
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  // Foreign key reference to the user who owns this integration
  @Column({ type: 'uuid' })
  public userId: string;

  // Identifier for which integration this is (e.g., "slack", "notion", "gmail")
  @Column({ type: 'varchar', length: 255 })
  public integrationId: string;

  // File path or registry key for the integration implementation (e.g., "integrations/slack")
  @Column({ type: 'varchar', length: 255 })
  public integrationDomain: string;

  // User-supplied label so multiple connections of the same integration
  // domain are distinguishable (e.g. two separate Gmail connections, or
  // several crawlers pointed at different sites). Nullable - existing
  // rows predate this field; callers fall back to the integration
  // catalog's own name (e.g. "Gmail") for display when unset.
  @Column({ type: 'varchar', length: 255, nullable: true })
  public name: string | null;

  // Authentication details like access tokens, refresh tokens, API keys, passwords (encrypted at rest)
  // Structure varies per integration type - sFTP uses username/password, OAuth uses tokens
  @Column({ type: 'jsonb', default: {} })
  public credentials: Record<string, any>;

  // User-provided configuration options (URLs, intervals, filters, channels, etc.)
  // Specific to each integration type
  @Column({ type: 'jsonb', default: {} })
  public config: Record<string, any>;

  // Metadata such as token expiry times, last sync time, or system info
  // Used for tracking integration state and health
  @Column({ type: 'jsonb', default: {} })
  public meta: Record<string, any>;

  // Current connection state - active, error, revoked, or pending
  @Column({
    type: 'enum',
    enum: UserIntegrationStatus,
    default: UserIntegrationStatus.PENDING,
  })
  public status: UserIntegrationStatus;

  // Polling state tracking
  // When the last sync completed
  @Column({ type: 'timestamptz', nullable: true })
  public lastSyncAt: Date | null;

  // When the next sync should occur
  @Column({ type: 'timestamptz', nullable: true })
  @Index()
  public nextSyncAt: Date | null;

  // Integration-specific sync state (cursors, tokens, last message IDs, etc.)
  @Column({ type: 'jsonb', default: {} })
  public syncState: Record<string, any>;

  // Polling status - whether background polling is active, paused, or errored
  @Column({
    type: 'enum',
    enum: UserIntegrationSyncStatus,
    default: UserIntegrationSyncStatus.ACTIVE,
  })
  public syncStatus: UserIntegrationSyncStatus;

  // How often to poll this integration (in minutes)
  @Column({ type: 'int', default: 15 })
  public pollIntervalMinutes: number;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamptz' })
  public deletedAt: Date | null;

  // Relations
  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: 'user_id' })
  public user: UserEntity;

  // Transform for JSON serialization (excludes sensitive credentials)
  toJSON() {
    const { credentials, ...result } = this;
    return {
      ...result,
      credentials: credentials ? '***REDACTED***' : undefined,
    };
  }
}
