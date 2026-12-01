import { Column, Entity, PrimaryColumn } from 'typeorm';

// One row while a task is refreshing an integration's OAuth credentials.
// A table rather than an advisory lock: the steps of a remote worker's
// refresh arrive as separate requests, so the lock can't belong to one
// database connection, and it has to expire if the worker dies.
@Entity('oauth_refresh_lock')
export class OauthRefreshLockEntity {
  @PrimaryColumn({
    type: 'uuid',
    primaryKeyConstraintName: 'PK_oauth_refresh_lock_user_integration_id',
  })
  public userIntegrationId: string;

  // The holder's proof of ownership.
  @Column({ type: 'uuid' })
  public lockValue: string;

  @Column({ type: 'timestamptz' })
  public expiresAt: Date;
}
