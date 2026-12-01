import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

// express-session's store. Not the same thing as user_session, which is
// only for looking up and managing a user's sessions: this table holds the
// session contents, and is what a request's cookie is checked against.
@Entity('session')
export class SessionEntity {
  @PrimaryColumn({
    type: 'varchar',
    length: 255,
    primaryKeyConstraintName: 'PK_session_sid',
  })
  public sid: string;

  @Column({ type: 'jsonb' })
  public data: Record<string, any>;

  @Column({ type: 'timestamptz' })
  @Index('IDX_session_expires_at')
  public expiresAt: Date;
}
