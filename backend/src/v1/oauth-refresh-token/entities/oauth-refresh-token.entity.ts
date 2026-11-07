import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  Index,
} from 'typeorm';

// Same shape and rotation rule as OauthAccessTokenEntity - see that
// entity's comment and plans/mcp-oauth-authorization.md. accessTokenId
// links to the access token this refresh token was issued alongside, so
// a given issuance (initial grant, or one rotation) is traceable as a
// pair even though they're two separate immutable rows.
@Entity('oauth_refresh_token')
export class OauthRefreshTokenEntity {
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

  @Column({ type: 'uuid' })
  public accessTokenId: string;

  @Column({ type: 'timestamptz' })
  public expiresAt: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamptz' })
  public deletedAt: Date | null;
}
