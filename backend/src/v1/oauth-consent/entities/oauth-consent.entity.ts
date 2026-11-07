import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  Index,
} from 'typeorm';

// Persistent per-(user, client) approval - see plans/mcp-oauth-authorization.md.
// First authorization request for a client shows the consent page; once a
// row exists here, future reauthorizations skip straight to issuing a code.
// Soft-deleting this row (revoking consent) cascades to soft-delete every
// access/refresh token issued under it - see OauthConsentService.deleteOne.
@Entity('oauth_consent')
@Index(['userId', 'oauthClientId'], { unique: true })
export class OauthConsentEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({ type: 'uuid' })
  @Index()
  public userId: string;

  @Column({ type: 'uuid' })
  public oauthClientId: string;

  // No real scope system yet (see plan doc's "no scopes for v1" decision) -
  // kept as a column now so adding real scopes later doesn't need a schema
  // change, always empty for now.
  @Column({ type: 'jsonb', default: [] })
  public scope: string[];

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamptz' })
  public deletedAt: Date | null;
}
