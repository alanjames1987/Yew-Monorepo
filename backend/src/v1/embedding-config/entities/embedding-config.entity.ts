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
@Index(['userId'])
export class EmbeddingConfigEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  // Whose config this is (and whose API key it holds)
  @Column({ type: 'uuid' })
  public userId: string;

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

  // Secret material the provider's adapter needs (API key, etc.). Plain
  // jsonb, no field-level encryption - mirrors UserIntegrationEntity's
  // credentials column exactly (see toJSON() below for the same redaction
  // trick).
  @Column({ type: 'jsonb', default: {} })
  public credentials: Record<string, any>;

  // Everything else the provider's adapter needs: model, baseUrl
  // (required for Ollama/self-hosted OpenAI-compatible servers), plus
  // chunking settings (chunkSize/chunkOverlap, measured in characters -
  // see the plan doc for why) and similarity metric override.
  @Column({ type: 'jsonb', default: {} })
  public config: Record<string, any>;

  // Not user-supplied - populated from the validation call's returned
  // vector length (see EmbeddingConfigService.createOne).
  @Column({ type: 'int', nullable: true })
  public dimension: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  // Transform for JSON serialization (excludes sensitive credentials) -
  // same trick as UserIntegrationEntity.toJSON().
  toJSON() {
    const { credentials, ...result } = this;
    return {
      ...result,
      credentials: credentials ? '***REDACTED***' : undefined,
    };
  }
}
