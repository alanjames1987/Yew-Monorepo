import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { UserIntegrationEntity } from '../../user-integration/entities/user-integration.entity';
import { EmbeddingConfigEntity } from '../../embedding-config/entities/embedding-config.entity';

// The actual selection mechanism for vector search (see
// plans/advanced-search-vector-embeddings.md). Attaching a config to an
// integration here is what makes the indexer generate embeddings for
// that integration's content against it - there is no per-content-row
// selection, it's always inherited from this table.
//
// chunkSize/chunkOverlap live here, not only on embedding_config, so one
// embedding_config (one provider/API key) can be reused across
// integrations with different chunking needs without duplicating
// credentials just to vary chunk size. Null means "use the
// embedding_config's own config.chunkSize/chunkOverlap" - resolved by
// EmbeddingIndexerService, not by a database default.
//
// userId is denormalized from the owning user_integration, same pattern
// UserIntegrationContentEntity already uses, so ownership-scoped queries
// (readMany/readOne/deleteOne) don't need a join back to user_integration.
@Entity('user_integration_embedding_config')
@Index(['userId'])
@Index(['userIntegrationId'])
@Index(['embeddingConfigId'])
@Index(['userIntegrationId', 'embeddingConfigId'], {
  unique: true,
  where: '"deleted_at" IS NULL',
})
export class UserIntegrationEmbeddingConfigEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({ type: 'uuid' })
  public userId: string;

  @Column({ type: 'uuid' })
  public userIntegrationId: string;

  @Column({ type: 'uuid' })
  public embeddingConfigId: string;

  @Column({ type: 'int', nullable: true })
  public chunkSize: number | null;

  @Column({ type: 'int', nullable: true })
  public chunkOverlap: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamptz' })
  public deletedAt: Date | null;

  @ManyToOne(() => UserIntegrationEntity)
  @JoinColumn({ name: 'user_integration_id' })
  public userIntegration: UserIntegrationEntity;

  @ManyToOne(() => EmbeddingConfigEntity)
  @JoinColumn({ name: 'embedding_config_id' })
  public embeddingConfig: EmbeddingConfigEntity;
}
