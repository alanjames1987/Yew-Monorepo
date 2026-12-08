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

import { PermissionEntity } from '../../permission/entities/permission.entity';
import { TeamEntity } from '../../team/entities/team.entity';

// One permission held by one team (Trello 8rgMr2wW). Everyone on the team
// holds it; people never hold permissions of their own.
//
// The database keeps the rules:
// - the permission must be a row in `permission`
// - deleting the team removes its permissions
// - a team holds each permission at most once
@Entity('team_grant')
@Index(['teamId', 'permission'], { unique: true })
export class TeamGrantEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({ type: 'uuid' })
  public teamId: string;

  @Column({ type: 'varchar', length: 255 })
  public permission: string;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  @ManyToOne(() => TeamEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'team_id' })
  public team: TeamEntity;

  @ManyToOne(() => PermissionEntity)
  @JoinColumn({ name: 'permission', referencedColumnName: 'name' })
  public permissionRow: PermissionEntity;
}
