import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  Index,
} from 'typeorm';

// A registered MCP harness (Claude's connector, Codex, OMP, etc.) - see
// plans/mcp-oauth-authorization.md. Public clients only: no clientSecret
// column at all, PKCE is the only protection, matching the fixed
// token_endpoint_auth_method "none".
//
// grant_types / response_types / token_endpoint_auth_method are NOT stored -
// they are static for this server (authorization_code+refresh_token / code /
// none), enforced in the authorize/token endpoints and hardcoded into the
// RFC 7591 registration response. See migration DropOauthClientStaticFields.
@Entity('oauth_client')
export class OauthClientEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  // The value sent as oauth_client_id on the wire - distinct from id so
  // rotating/reissuing it never changes this row's primary key.
  @Column({ type: 'varchar', length: 255, unique: true })
  @Index()
  public clientId: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  public clientName: string | null;

  // The one client-supplied RFC 7591 field we store - validated by
  // membership on every authorize/token call, see oauth-flow.controller.ts.
  @Column({ type: 'jsonb' })
  public redirectUris: string[];

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamptz' })
  public deletedAt: Date | null;
}
