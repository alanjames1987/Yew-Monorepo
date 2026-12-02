import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  Index,
} from 'typeorm';

// An append-only audit trail of rag_config. Every time a rag_config is
// created or updated, RagConfigService writes one row here capturing the
// config's full state (minus the secret apiKey) as a jsonb snapshot, so the
// config at any past point in time can be reconstructed (Trello Wyn4O8uH).
//
// Follows the cascade-FK rule (see docs/developer-docs/style/README.md):
// user_id is carried down from the parent rag_config, read off the record at
// write time - never from caller input. No soft-delete: history is
// append-only and rows are removed only when the parent rag_config is
// deleted (ON DELETE CASCADE).
@Entity('rag_config_history')
@Index(['ragConfigId'])
@Index(['organizationId'])
@Index(['createdByUserId'])
export class RagConfigHistoryEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  // The rag_config this snapshot belongs to. FK with ON DELETE CASCADE - a
  // deleted config takes its history with it.
  @Column({ type: 'uuid' })
  public ragConfigId: string;

  // Carried down from the parent config at write time (ancestor-key rule),
  // so history can be scoped to the owning organization without a join.
  @Column({ type: 'uuid' })
  public organizationId: string;

  // Who made the change this row records.
  @Column({ type: 'uuid' })
  public createdByUserId: string;

  // Full snapshot of the rag_config's fields as they were at this moment.
  // The secret apiKey is deliberately excluded - it's never returned over the
  // API, same posture as RagConfigService.toRagConfig()'s redaction.
  @Column({ type: 'jsonb' })
  public snapshot: Record<string, any>;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;
}
