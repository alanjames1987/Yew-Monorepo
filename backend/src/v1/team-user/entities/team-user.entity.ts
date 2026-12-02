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

import { OrganizationUserEntity } from '../../organization-user/entities/organization-user.entity';
import { TeamEntity } from '../../team/entities/team.entity';

// Join table: who is on which team.
//
// organizationId is stored here so two composite foreign keys can enforce
// the rules in the database: the team must belong to the organization, and
// so must the person. Removing someone from an organization therefore
// removes them from all of its teams.
@Entity('team_user')
@Unique(['teamId', 'userId'])
@Index(['organizationId', 'userId'])
export class TeamUserEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({ type: 'uuid' })
  public organizationId: string;

  @Column({ type: 'uuid' })
  public teamId: string;

  @Column({ type: 'uuid' })
  public userId: string;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  @ManyToOne(() => TeamEntity, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'team_id', referencedColumnName: 'id' },
    { name: 'organization_id', referencedColumnName: 'organizationId' },
  ])
  public team: TeamEntity;

  @ManyToOne(() => OrganizationUserEntity, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'organization_id', referencedColumnName: 'organizationId' },
    { name: 'user_id', referencedColumnName: 'userId' },
  ])
  public organizationUser: OrganizationUserEntity;
}
