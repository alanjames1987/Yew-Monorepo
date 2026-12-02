import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

// A user's configured LLM for RAG - turning retrieved search results into
// an answer. Same shape as AgentConfigEntity (provider routing key + flat
// model/baseUrl/apiKey columns, see src/common/llm/build-chat-model.ts),
// plus a personality prompt. How a config is picked at answer time is
// decided later, not here.
@Entity('rag_config')
@Index(['organizationId'])
@Index(['createdByUserId'])
export class RagConfigEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  // The organization that owns this config (and its API key). Every
  // member uses the organization's configs (Trello yZHpHevi).
  @Column({ type: 'uuid' })
  public organizationId: string;

  // Who created it. Kept for auditing; it gives no extra access.
  @Column({ type: 'uuid' })
  public createdByUserId: string;

  // Routing key for buildChatModel() - code-defined, not a foreign key
  // (e.g. 'openai', 'anthropic', 'ollama', 'google-genai', 'mistralai')
  @Column({ type: 'varchar', length: 100 })
  public provider: string;

  // User-supplied label so multiple configs are distinguishable. Callers
  // fall back to config.model for display when unset.
  @Column({ type: 'varchar', length: 255, nullable: true })
  public name: string | null;

  // The model the adapter runs (required). See
  // src/common/llm/build-chat-model.ts.
  @Column({ type: 'text' })
  public model: string;

  // Optional base URL for self-hosted or OpenAI-compatible servers.
  @Column({ type: 'text', nullable: true })
  public baseUrl: string | null;

  // Secret material the provider's adapter needs. Write-only - redacted by
  // toJSON() below and never mapped into API responses (see
  // rag-config.service.ts toRagConfig()).
  @Column({ type: 'text', nullable: true })
  public apiKey: string | null;

  // A personality added to the model's built-in behavior when it runs.
  // Plain text, no placeholders.
  @Column({ type: 'text', nullable: true })
  public prompt: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  // Transform for JSON serialization (redacts the sensitive apiKey) -
  // same trick as UserIntegrationEntity.toJSON().
  toJSON() {
    const { apiKey, ...result } = this;
    return {
      ...result,
      apiKey: apiKey ? '***REDACTED***' : undefined,
    };
  }
}
