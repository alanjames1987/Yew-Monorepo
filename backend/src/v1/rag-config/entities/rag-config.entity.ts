import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

// A user's configured LLM for RAG - turning retrieved search results into
// an answer. Same shape as EmbeddingConfigEntity (provider routing key +
// raw credentials/config blobs, see src/common/llm/build-chat-model.ts),
// plus a personality prompt. How a config is picked at answer time is
// decided later, not here.
@Entity('rag_config')
@Index(['userId'])
export class RagConfigEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  // Whose config this is (and whose API key it holds)
  @Column({ type: 'uuid' })
  public userId: string;

  // Routing key for buildChatModel() - code-defined, not a foreign key
  // (e.g. 'openai', 'anthropic', 'ollama', 'google-genai', 'mistralai')
  @Column({ type: 'varchar', length: 100 })
  public provider: string;

  // User-supplied label so multiple configs are distinguishable. Callers
  // fall back to config.model for display when unset.
  @Column({ type: 'varchar', length: 255, nullable: true })
  public name: string | null;

  // Secret material the provider's adapter needs (apiKey). Plain jsonb,
  // redacted by toJSON() below - same as EmbeddingConfigEntity.
  @Column({ type: 'jsonb', default: {} })
  public credentials: Record<string, any>;

  // Everything else the adapter needs: model (required) and baseUrl
  // (optional, for self-hosted or OpenAI-compatible servers).
  @Column({ type: 'jsonb', default: {} })
  public config: Record<string, any>;

  // A personality added to the model's built-in behavior when it runs.
  // Plain text, no placeholders.
  @Column({ type: 'text', nullable: true })
  public prompt: string | null;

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
