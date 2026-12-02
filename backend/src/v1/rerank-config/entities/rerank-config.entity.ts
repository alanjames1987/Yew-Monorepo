import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

// A user's configured cross-encoder reranker - the final precision stage
// that reorders fused search candidates by true query relevance. Same flat
// shape as RagConfigEntity/AgentConfigEntity (provider routing key + flat
// model/baseUrl/apiKey columns), but driven by a direct Cohere-compatible
// /rerank HTTP call rather than LangChain - see
// src/common/llm/build-reranker.ts. topN is the rerank-specific knob (how
// many results to keep). How a config is wired into search is decided
// later, not here.
@Entity('rerank_config')
@Index(['organizationId'])
@Index(['createdByUserId'])
export class RerankConfigEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  // The organization that owns this config (and its API key). Every
  // member uses the organization's configs (Trello yZHpHevi).
  @Column({ type: 'uuid' })
  public organizationId: string;

  // Who created it. Kept for auditing; it gives no extra access.
  @Column({ type: 'uuid' })
  public createdByUserId: string;

  // Routing key for rerank() - code-defined, not a foreign key
  // (e.g. 'infinity', 'cohere', 'jina', 'voyage')
  @Column({ type: 'varchar', length: 100 })
  public provider: string;

  // User-supplied label so multiple configs are distinguishable. Callers
  // fall back to config.model for display when unset.
  @Column({ type: 'varchar', length: 255, nullable: true })
  public name: string | null;

  // The reranker model (required), e.g. 'BAAI/bge-reranker-v2-m3' for
  // Infinity, 'rerank-v3.5' for Cohere.
  @Column({ type: 'text' })
  public model: string;

  // Optional base URL. Required for 'infinity' (self-hosted); the hosted
  // providers fall back to their default endpoint when unset.
  @Column({ type: 'text', nullable: true })
  public baseUrl: string | null;

  // Secret material for hosted providers (Cohere/Jina/Voyage). Write-only -
  // redacted by toJSON() below and never mapped into API responses (see
  // rerank-config.service.ts toRerankConfig()). Not needed for a
  // self-hosted Infinity.
  @Column({ type: 'text', nullable: true })
  public apiKey: string | null;

  // How many top results the reranker should return (optional). Null means
  // the caller decides at rerank time.
  @Column({ type: 'int', nullable: true })
  public topN: number | null;

  // The candidate window: how many top fused search results get fed into the
  // reranker. Admin-tunable relevance/latency knob, bounded by a hard ceiling
  // in the DTO/service (RERANK_MAX_CANDIDATE_LIMIT). Defaults to
  // RERANK_DEFAULT_CANDIDATE_LIMIT (200).
  @Column({ type: 'int', default: 200 })
  public candidateLimit: number;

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
