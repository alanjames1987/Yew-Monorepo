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
// column at all, PKCE is the only protection, matching
// token_endpoint_auth_method "none".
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

  // RFC 7591 registration fields we actually use. redirectUris is the one
  // validated on every authorize/token call - see oauth-flow.controller.ts.
  @Column({ type: 'jsonb' })
  public redirectUris: string[];

  @Column({ type: 'jsonb', default: ['authorization_code', 'refresh_token'] })
  public grantTypes: string[];

  @Column({ type: 'jsonb', default: ['code'] })
  public responseTypes: string[];

  // Always "none" for now - public clients only, see plan doc.
  @Column({ type: 'varchar', length: 50, default: 'none' })
  public tokenEndpointAuthMethod: string;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamptz' })
  public deletedAt: Date | null;
}
