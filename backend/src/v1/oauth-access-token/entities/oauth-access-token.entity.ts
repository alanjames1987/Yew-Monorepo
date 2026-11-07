import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  Index,
} from 'typeorm';

// One immutable row per issuance - see plans/mcp-oauth-authorization.md.
// Refresh rotation INSERTS a new row rather than updating this one in
// place, so every token ever issued stays queryable for auditing.
// deletedAt is only ever set by an explicit revocation (consent-grant
// cascade, or superseded-by-rotation) - never by this row's own expiresAt
// passing on its own; Postgres has no TTL mechanism, and conflating
// "quietly expired" with "actively revoked" would destroy the distinction
// an audit trail exists to preserve. See OauthAccessTokenService.
@Entity('oauth_access_token')
export class OauthAccessTokenEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  @Index()
  public token: string;

  @Column({ type: 'uuid' })
  public oauthClientId: string;

  @Column({ type: 'uuid' })
  @Index()
  public userId: string;

  @Column({ type: 'uuid' })
  public oauthConsentId: string;

  @Column({ type: 'timestamptz' })
  public expiresAt: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamptz' })
  public deletedAt: Date | null;
}
