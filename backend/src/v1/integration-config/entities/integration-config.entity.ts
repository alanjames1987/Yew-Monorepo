import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

// Per-user, per-integration-domain configuration for an integration *type*
// (Trello X3rgINAD) - e.g. a user's own Google OAuth client id/secret for the
// Gmail integration. This is a SECOND, separate level of config from the
// per-user-integration setup stored on user_integration: one integration_config
// row per (userId, integrationDomain) supplies the integration-type config,
// which the plugin receives at runtime as `__integrationConfig` (see
// PollingProcessor, merged alongside `__config`/`__syncState`).
//
// Scoped per user for now; when companies land this becomes per-company and the
// structure gets reworked then (deliberately NOT built for companies yet).
//
// `credentials` holds the configFlow field values as a flat bag (e.g.
// { clientId, clientSecret }). Stored as cleartext for this pass - encryption
// at rest is a later pass - but redacted by toJSON() and never mapped into API
// responses (see integration-config.service.ts toIntegrationConfig()).
@Entity('integration_config')
@Index('IDX_integration_config_organization_id', ['organizationId'])
@Index(['userId'])
@Index(
  'UQ_integration_config_user_id_organization_id_integration_domain',
  ['userId', 'organizationId', 'integrationDomain'],
  { unique: true },
)
export class IntegrationConfigEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  // The organization this belongs to (Trello ejNdM3Ei)
  @Column({ type: 'uuid' })
  public organizationId: string;

  // Whose config this is (and whose secret material it holds).
  @Column({ type: 'uuid' })
  public userId: string;

  // Which integration type this config is for - matches
  // UserIntegrationEntity.integrationDomain (e.g. 'gmail').
  @Column({ type: 'varchar', length: 255 })
  public integrationDomain: string;

  // The configFlow field values for this integration type. Write-only secret
  // material - redacted by toJSON() and never mapped into API responses.
  @Column({ type: 'jsonb', default: {} })
  public credentials: Record<string, any>;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  // Redacts credentials for JSON serialization - same trick as
  // AgentConfigEntity.toJSON() / UserIntegrationEntity.toJSON().
  toJSON() {
    const { credentials, ...result } = this;
    return {
      ...result,
      credentials:
        credentials && Object.keys(credentials).length > 0
          ? '***REDACTED***'
          : undefined,
    };
  }
}
