import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { UserIntegrationEntity } from '../../user-integration/entities/user-integration.entity';
import { EmbeddingConfigEntity } from './embedding-config.entity';

// The actual selection mechanism for vector search (see
// plans/advanced-search-vector-embeddings.md "user_integration_embedding_config
// - the actual selection mechanism"). Attaching a config to an integration
// here is what makes the indexer generate embeddings for that
// integration's content against that config - there is no per-content-row
// selection, it's always inherited from this table.
@Entity('user_integration_embedding_config')
@Index(['userIntegrationId'])
@Index(['embeddingConfigId'])
@Index(['userIntegrationId', 'embeddingConfigId'], { unique: true })
export class UserIntegrationEmbeddingConfigEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({ type: 'uuid' })
  public userIntegrationId: string;

  @Column({ type: 'uuid' })
  public embeddingConfigId: string;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @ManyToOne(() => UserIntegrationEntity)
  @JoinColumn({ name: 'user_integration_id' })
  public userIntegration: UserIntegrationEntity;

  @ManyToOne(() => EmbeddingConfigEntity)
  @JoinColumn({ name: 'embedding_config_id' })
  public embeddingConfig: EmbeddingConfigEntity;
}
