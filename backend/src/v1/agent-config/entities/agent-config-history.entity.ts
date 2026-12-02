import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { AgentConfigEntity } from './agent-config.entity';

// An append-only audit trail for agent_config (Trello l9BQ8uCV). One row is
// written every time an agent_config is created or updated, capturing the
// config's full field state at that moment in the `snapshot` jsonb, so we can
// see what any config was at any point in time. Rows are never updated.
//
// Per the cascade-FK rule (docs/developer-docs/style/README.md), the child
// carries every ancestor id: user_id is copied off the parent agent_config at
// write time (not from caller input). Deleting an agent_config cascades and
// removes its history (ON DELETE CASCADE, see the migration). The snapshot
// mirrors the public agent_config shape and deliberately excludes the
// write-only apiKey secret, so history reads never leak credentials.
@Entity('agent_config_history')
@Index(['agentConfigId'])
@Index(['organizationId'])
@Index(['createdByUserId'])
export class AgentConfigHistoryEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  // The agent_config this snapshot belongs to.
  @Column({ type: 'uuid' })
  public agentConfigId: string;

  // Carried down from the parent config at write time (ancestor-key rule),
  // so history can be scoped to the owning organization without a join.
  @Column({ type: 'uuid' })
  public organizationId: string;

  // Who made the change this row records.
  @Column({ type: 'uuid' })
  public createdByUserId: string;

  // Full snapshot of the agent_config's fields as they were when this row was
  // written (public shape - no apiKey).
  @Column({ type: 'jsonb' })
  public snapshot: Record<string, any>;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  // Relations
  @ManyToOne(() => AgentConfigEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'agent_config_id' })
  agentConfig: AgentConfigEntity;
}
