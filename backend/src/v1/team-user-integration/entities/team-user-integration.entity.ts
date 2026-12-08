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

import { TeamEntity } from '../../team/entities/team.entity';
import { UserIntegrationEntity } from '../../user-integration/entities/user-integration.entity';

// One integration shared with one team (Trello 8rgMr2wW), like a GitHub repo
// given to a team. Its owner shares it; the team's `.others` permissions then
// reach it, and nothing of an integration shows to anyone until it's shared.
//
// Deleting the team or the integration removes the share.
@Entity('team_user_integration')
@Index(['teamId', 'userIntegrationId'], { unique: true })
@Index(['userIntegrationId'])
export class TeamUserIntegrationEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({ type: 'uuid' })
  public teamId: string;

  @Column({ type: 'uuid' })
  public userIntegrationId: string;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  @ManyToOne(() => TeamEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'team_id' })
  public team: TeamEntity;

  @ManyToOne(() => UserIntegrationEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_integration_id' })
  public userIntegration: UserIntegrationEntity;
}
