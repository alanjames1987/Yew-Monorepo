import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  JoinColumn,
  ManyToOne,
} from 'typeorm';

import { OrganizationEntity } from '../../organization/entities/organization.entity';
import { TeamEntity } from '../../team/entities/team.entity';
import { EmbeddingConfigEntity } from '../../embedding-config/entities/embedding-config.entity';
import { RagConfigEntity } from '../../rag-config/entities/rag-config.entity';
import { AgentConfigEntity } from '../../agent-config/entities/agent-config.entity';
import { RerankConfigEntity } from '../../rerank-config/entities/rerank-config.entity';
import { CitationConfigEntity } from '../../citation-config/entities/citation-config.entity';

// The configs a team searches with (Trello 8rgMr2wW): people on it search,
// summarize and ask agents with these without being able to read the
// configs. One row per team; deleting a config clears it here.
@Entity('team_config')
@Index(['teamId'], { unique: true })
export class TeamConfigEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({ type: 'uuid' })
  public organizationId: string;

  @Column({ type: 'uuid' })
  public teamId: string;

  @Column({ type: 'uuid', nullable: true })
  public embeddingConfigId: string | null;

  @Column({ type: 'uuid', nullable: true })
  public ragConfigId: string | null;

  @Column({ type: 'uuid', nullable: true })
  public agentConfigId: string | null;

  @Column({ type: 'uuid', nullable: true })
  public rerankConfigId: string | null;

  @Column({ type: 'uuid', nullable: true })
  public citationConfigId: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  @ManyToOne(() => OrganizationEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  public organization: OrganizationEntity;

  @ManyToOne(() => TeamEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'team_id' })
  public team: TeamEntity;

  @ManyToOne(() => EmbeddingConfigEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'embedding_config_id' })
  public embeddingConfig: EmbeddingConfigEntity | null;

  @ManyToOne(() => RagConfigEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'rag_config_id' })
  public ragConfig: RagConfigEntity | null;

  @ManyToOne(() => AgentConfigEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'agent_config_id' })
  public agentConfig: AgentConfigEntity | null;

  @ManyToOne(() => RerankConfigEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'rerank_config_id' })
  public rerankConfig: RerankConfigEntity | null;

  @ManyToOne(() => CitationConfigEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'citation_config_id' })
  public citationConfig: CitationConfigEntity | null;
}
