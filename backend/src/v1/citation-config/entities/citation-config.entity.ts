import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

// A user's configured cross-encoder for citation/attribution - the stage
// that scores each source passage against a generated summary and keeps
// only the ones that genuinely support it. Same flat shape as
// RagConfigEntity/AgentConfigEntity (provider routing key + flat
// model/baseUrl/apiKey columns) and the SAME kind of Cohere-compatible
// /rerank cross-encoder endpoint as rerank_config, so it reuses the same
// provider set and validation - see src/common/llm/build-reranker.ts.
// minConfidence is the citation-specific knob (the support-score cutoff).
// How a config is wired into the summary pipeline is decided later, not
// here.
@Entity('citation_config')
@Index(['organizationId'])
@Index(['createdByUserId'])
export class CitationConfigEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  // The organization that owns this config (and its API key). Every
  // member uses the organization's configs (Trello yZHpHevi).
  @Column({ type: 'uuid' })
  public organizationId: string;

  // Who created it. Kept for auditing; it gives no extra access.
  @Column({ type: 'uuid' })
  public createdByUserId: string;

  // Routing key for the cross-encoder call - code-defined, not a foreign key
  // (e.g. 'infinity', 'cohere', 'jina', 'voyage')
  @Column({ type: 'varchar', length: 100 })
  public provider: string;

  // User-supplied label so multiple configs are distinguishable. Callers
  // fall back to config.model for display when unset.
  @Column({ type: 'varchar', length: 255, nullable: true })
  public name: string | null;

  // The cross-encoder model (required), e.g. 'BAAI/bge-reranker-v2-m3' for
  // Infinity, 'rerank-v3.5' for Cohere.
  @Column({ type: 'text' })
  public model: string;

  // Optional base URL. Required for 'infinity' (self-hosted); the hosted
  // providers fall back to their default endpoint when unset.
  @Column({ type: 'text', nullable: true })
  public baseUrl: string | null;

  // Secret material for hosted providers (Cohere/Jina/Voyage). Write-only -
  // redacted by toJSON() below and never mapped into API responses (see
  // citation-config.service.ts toCitationConfig()). Not needed for a
  // self-hosted Infinity.
  @Column({ type: 'text', nullable: true })
  public apiKey: string | null;

  // The absolute support-score cutoff (0..1). A source is kept as a citation
  // only if its cross-encoder score against the generated summary is
  // >= minConfidence. Higher means stricter attribution (fewer, better-
  // supported citations); lower keeps more. Defaults to 0.5.
  @Column({ type: 'float', default: 0.5 })
  public minConfidence: number;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  // Transform for JSON serialization (redacts the sensitive apiKey) -
  // same trick as RagConfigEntity.toJSON().
  toJSON() {
    const { apiKey, ...result } = this;
    return {
      ...result,
      apiKey: apiKey ? '***REDACTED***' : undefined,
    };
  }
}
