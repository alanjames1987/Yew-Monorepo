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
import { UserEntity } from '../../user/entities/user.entity';

// An invitation to join Canknowpy: whoever opens its link signs up as
// `email` and joins the organization and team. The link is the only
// credential, so the id is a random (v4) UUID that can't be guessed. Used
// once: accepting it, or revoking it, deletes the row. Canknowpy sends no email;
// whoever created it shares the link.
@Entity('invitation')
@Index(['organizationId'])
@Index(['createdByUserId'])
export class InvitationEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({ type: 'varchar', length: 255 })
  public email: string;

  @Column({ type: 'uuid' })
  public organizationId: string;

  @Column({ type: 'uuid' })
  public teamId: string;

  @Column({ type: 'uuid' })
  public createdByUserId: string;

  // A week after it's made; an expired link is refused
  @Column({ type: 'timestamptz' })
  public expiresAt: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  @ManyToOne(() => OrganizationEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  public organization: OrganizationEntity;

  // The team must be in the organization, which the database enforces
  @ManyToOne(() => TeamEntity, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'team_id', referencedColumnName: 'id' },
    { name: 'organization_id', referencedColumnName: 'organizationId' },
  ])
  public team: TeamEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'created_by_user_id' })
  public createdByUser: UserEntity;
}
