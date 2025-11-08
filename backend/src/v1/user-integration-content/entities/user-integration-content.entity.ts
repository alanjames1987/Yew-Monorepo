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

import { UserEntity } from '../../user/entities/user.entity';
import { UserIntegrationEntity } from '../../user-integration/entities/user-integration.entity';

@Entity('user_integration_content')
@Index(['userId'])
@Index(['userIntegrationId'])
@Index(['integrationDomain'])
@Index(['externalId'])
@Index(['externalTimestamp'])
export class UserIntegrationContentEntity {
  // Unique identifier for this content record
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  // Foreign key reference to the user who owns this content
  @Column({ type: 'uuid' })
  public userId: string;

  // Foreign key reference to the user-integration that retrieved this content
  @Column({ type: 'uuid' })
  public userIntegrationId: string;

  // Integration source (e.g., "gmail", "ftp", "slack")
  @Column({ type: 'varchar', length: 255 })
  public integrationDomain: string;

  // The actual content data - flexible structure per integration type
  // V1: All content stored inline here
  // Future: May be null if content is stored externally in S3
  @Column({ type: 'jsonb' })
  public content: Record<string, any>;

  // Additional metadata about the content (size, sender, subject, etc.)
  @Column({ type: 'jsonb', default: {} })
  public contentMetadata: Record<string, any>;

  // Size of content in bytes - used to track if external storage is needed
  @Column({ type: 'int', nullable: true })
  public contentSize: number | null;

  // Original ID from the external system (Gmail message ID, FTP file path, Slack message ID, etc.)
  @Column({ type: 'varchar', length: 500, nullable: true })
  public externalId: string | null;

  // When the content was created/sent in the external system
  @Column({ type: 'timestamp', nullable: true })
  public externalTimestamp: Date | null;

  @CreateDateColumn()
  public createdAt: Date;

  @UpdateDateColumn()
  public updatedAt: Date;

  @DeleteDateColumn()
  public deletedAt: Date | null;

  // Relations
  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: 'user_id' })
  public user: UserEntity;

  @ManyToOne(() => UserIntegrationEntity)
  @JoinColumn({ name: 'user_integration_id' })
  public userIntegration: UserIntegrationEntity;
}
