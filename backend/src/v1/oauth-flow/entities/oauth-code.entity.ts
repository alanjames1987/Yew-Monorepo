import { Column, Entity, PrimaryColumn } from 'typeorm';

// Authorization codes - see OauthCodeService.
@Entity('oauth_code')
export class OauthCodeEntity {
  @PrimaryColumn({
    type: 'varchar',
    length: 255,
    primaryKeyConstraintName: 'PK_oauth_code_code',
  })
  public code: string;

  @Column({ type: 'uuid' })
  public oauthClientId: string;

  @Column({ type: 'uuid' })
  public userId: string;

  @Column({ type: 'uuid' })
  public oauthConsentId: string;

  @Column({ type: 'text' })
  public redirectUri: string;

  @Column({ type: 'text' })
  public codeChallenge: string;

  @Column({ type: 'text' })
  public codeChallengeMethod: string;

  @Column({ type: 'text' })
  public resource: string;

  @Column({ type: 'timestamptz' })
  public expiresAt: Date;
}
