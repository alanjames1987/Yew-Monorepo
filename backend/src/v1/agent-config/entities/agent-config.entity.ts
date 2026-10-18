import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

// A user's configured LLM for internal agent processes driven through the
// MCP server. Same shape as RagConfigEntity (provider routing key + raw
// credentials/config blobs, see src/common/llm/build-chat-model.ts, plus
// a personality prompt), with a cap on steps per run. How the agent
// backend uses a config is decided later, not here.
@Entity('agent_config')
@Index(['userId'])
export class AgentConfigEntity {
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

  // The most steps (model calls / tool rounds) one agent run may take
  // before it's stopped, so a looping agent can't run up the provider
  // bill. A dedicated field rather than part of the prompt, so it's
  // enforced by code instead of left to the model.
  @Column({ type: 'int', default: 10 })
  public maxSteps: number;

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
