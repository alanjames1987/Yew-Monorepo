import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  JoinColumn,
  ManyToOne,
  Unique,
} from 'typeorm';

import { OrganizationEntity } from '../../organization/entities/organization.entity';

// Owned by exactly one organization. Can't be shared or moved.
@Entity('team')
@Index(['organizationId'])
@Index(['organizationId', 'isDefault'], { unique: true, where: '"is_default"' })
// Redundant with the primary key on its own, but team_user's composite
// foreign key needs a unique constraint to point at.
@Unique(['id', 'organizationId'])
export class TeamEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({ type: 'uuid' })
  public organizationId: string;

  @Column({ type: 'varchar', length: 255 })
  public name: string;

  // The organization's "Main" team, which everyone joining the organization
  // is put on. One per organization, and it can't be deleted.
  @Column({ type: 'boolean', default: false })
  public isDefault: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  @ManyToOne(() => OrganizationEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  public organization: OrganizationEntity;
}
