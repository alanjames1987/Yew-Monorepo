import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { SearchQueryEntity } from '../../search/entities/search-query.entity';
import { AgentConfigEntity } from '../../agent-config/entities/agent-config.entity';

// The generated agent answer for a single search (Trello QVKPyvZG). Follows a
// create-first / update-last lifecycle: a claim row is inserted up front with
// `output` NULL (reserving the one slot for the search), then filled in once
// the agent finishes. Exactly one agent_output may exist per search_query,
// enforced by the unique index on search_query_id.
//
// Per the cascade-FK rule (docs/developer-docs/style/README.md), the child
// carries every ancestor id: user_id is stored directly. Deleting the parent
// search_query - or the agent_config this answer was produced with - cascades
// and removes the agent_output (ON DELETE CASCADE, see the migration).
@Entity('agent_output')
@Index('IDX_agent_output_organization_id', ['organizationId'])
@Index(['userId'])
// One agent_output per search_query - the claim/guard backstop.
@Index(['searchQueryId'], { unique: true })
export class AgentOutputEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  // The organization this belongs to (Trello ejNdM3Ei)
  @Column({ type: 'uuid' })
  public organizationId: string;

  // Whose search (and whose agent answer) this is.
  @Column({ type: 'uuid' })
  public userId: string;

  // The search this answer was generated for. Unique - one answer per search.
  @Column({ type: 'uuid' })
  public searchQueryId: string;

  // The agent_config used to produce this answer.
  @Column({ type: 'uuid' })
  public agentConfigId: string;

  // The generated answer text. NULL on the initial claim row, filled in by
  // complete() once the agent run finishes.
  @Column({ type: 'text', nullable: true })
  public output: string | null;

  // The agent's whole final 'completion' event (outcome, stepsUsed, sources,
  // errorDetail), kept so a stored answer replays exactly (qpjOXRxe). Null on
  // a claim row and on rows written before it was added.
  @Column({ type: 'jsonb', nullable: true })
  public completion: Record<string, any> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  // Relations
  @ManyToOne(() => SearchQueryEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'search_query_id' })
  searchQuery: SearchQueryEntity;

  @ManyToOne(() => AgentConfigEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'agent_config_id' })
  agentConfig: AgentConfigEntity;
}
