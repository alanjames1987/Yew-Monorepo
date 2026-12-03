import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  JoinColumn,
  ManyToOne,
  Check,
} from 'typeorm';

import { OrganizationEntity } from '../../organization/entities/organization.entity';
import { OrganizationUserEntity } from '../../organization-user/entities/organization-user.entity';
import { PermissionEntity } from '../../permission/entities/permission.entity';
import { TeamEntity } from '../../team/entities/team.entity';
import { TeamUserEntity } from '../../team-user/entities/team-user.entity';
import { UserEntity } from '../../user/entities/user.entity';

// One permission given to one user, in exactly one organization or one team
// (Trello jvDLQgTu). Nothing reads grants yet.
//
// The database keeps the rules:
// - the check allows exactly one of organizationId and teamId
// - the permission must be a row in `permission`
// - the user must be a member of the organization, or on the team, through
//   composite foreign keys to organization_user and team_user. Leaving the
//   organization or team removes the grants with it.
// - the same permission can't be granted twice in the same place
@Entity('grant')
@Check(
  'CHK_grant_organization_or_team',
  '("organization_id" IS NULL) <> ("team_id" IS NULL)',
)
@Index(['userId', 'organizationId', 'permission'], {
  unique: true,
  where: '"organization_id" IS NOT NULL',
})
@Index(['userId', 'teamId', 'permission'], {
  unique: true,
  where: '"team_id" IS NOT NULL',
})
@Index(['organizationId'])
@Index(['teamId'])
export class GrantEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({ type: 'uuid' })
  public userId: string;

  @Column({ type: 'uuid', nullable: true })
  public organizationId: string | null;

  @Column({ type: 'uuid', nullable: true })
  public teamId: string | null;

  @Column({ type: 'varchar', length: 255 })
  public permission: string;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  public user: UserEntity;

  @ManyToOne(() => OrganizationEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  public organization: OrganizationEntity | null;

  @ManyToOne(() => TeamEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'team_id' })
  public team: TeamEntity | null;

  @ManyToOne(() => PermissionEntity)
  @JoinColumn({ name: 'permission', referencedColumnName: 'name' })
  public permissionRow: PermissionEntity;

  // Not checked when organizationId is null (a team grant)
  @ManyToOne(() => OrganizationUserEntity, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'organization_id', referencedColumnName: 'organizationId' },
    { name: 'user_id', referencedColumnName: 'userId' },
  ])
  public organizationUser: OrganizationUserEntity | null;

  // Not checked when teamId is null (an organization grant)
  @ManyToOne(() => TeamUserEntity, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'team_id', referencedColumnName: 'teamId' },
    { name: 'user_id', referencedColumnName: 'userId' },
  ])
  public teamUser: TeamUserEntity | null;
}
