import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

// A user's specific instance of one embedding provider - not a row in a
// fixed "provider type" table (there isn't one; see
// backend/src/v1/embedding-config/providers/build-embeddings.ts for why).
// V1 deliberately takes near-raw JSON for `credentials`/`config` rather
// than a manifest-driven schema per provider - see
// plans/advanced-search-vector-embeddings.md "V1 scope decision".
@Entity('embedding_config')
@Index(['organizationId'])
@Index(['createdByUserId'])
export class EmbeddingConfigEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  // The organization that owns this config (and its API key). Every
  // member uses the organization's configs (Trello yZHpHevi).
  @Column({ type: 'uuid' })
  public organizationId: string;

  // Who created it. Kept for auditing; it gives no extra access.
  @Column({ type: 'uuid' })
  public createdByUserId: string;

  // Routing key for buildEmbeddings() - not a foreign key, provider types
  // are code-defined, not a database table (e.g. 'openai', 'ollama',
  // 'voyage', 'google-genai', 'mistralai')
  @Column({ type: 'varchar', length: 100 })
  public provider: string;

  // User-supplied label so multiple configs are distinguishable in a
  // dropdown (e.g. picking between two ollama configs both named
  // "ollama"/config.model isn't enough once there are several). Nullable
  // - existing configs predate this field; callers fall back to
  // config.model for display when unset.
  @Column({ type: 'varchar', length: 255, nullable: true })
  public name: string | null;

  // Which model the provider's adapter embeds with (e.g.
  // 'text-embedding-3-small'). Required - every config has one.
  @Column({ type: 'text' })
  public model: string;

  // Endpoint override, required for Ollama/self-hosted OpenAI-compatible
  // servers, null for hosted providers that use their default endpoint.
  @Column({ type: 'text', nullable: true })
  public baseUrl: string | null;

  // Chunking settings, measured in characters - see the plan doc for why.
  // Nullable: callers fall back to a hardcoded default when unset.
  @Column({ type: 'int', nullable: true })
  public chunkSize: number | null;

  @Column({ type: 'int', nullable: true })
  public chunkOverlap: number | null;

  // Secret material the provider's adapter needs (API key, etc.). No
  // field-level encryption - mirrors UserIntegrationEntity's credentials
  // handling. Redacted out of API responses (see toJSON() below and the
  // service's toEmbeddingConfig()).
  @Column({ type: 'text', nullable: true })
  public apiKey: string | null;

  // Not user-supplied - populated from the validation call's returned
  // vector length (see EmbeddingConfigService.createOne).
  @Column({ type: 'int', nullable: true })
  public dimension: number | null;

  // When true, this config is attached automatically to every integration
  // the user adds from now on (UserIntegrationService.createOne). Future
  // only - turning it on or off never touches existing attachments.
  @Column({ type: 'boolean', default: false })
  public alwaysApply: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  // Transform for JSON serialization (excludes the sensitive apiKey) -
  // same trick as UserIntegrationEntity.toJSON().
  toJSON() {
    const { apiKey, ...result } = this;
    return {
      ...result,
      apiKey: apiKey ? '***REDACTED***' : undefined,
    };
  }
}
