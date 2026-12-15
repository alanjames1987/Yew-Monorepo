import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  DeleteDateColumn,
  Index,
  JoinColumn,
  ManyToOne,
} from 'typeorm';

import { OrganizationEntity } from '../../organization/entities/organization.entity';
import { PermissionEntity } from '../../permission/entities/permission.entity';
import { UserEntity } from '../../user/entities/user.entity';

// One permission held by one person in one organization (Trello pdbQfza6).
// Rows are never deleted by the app: removing a grant sets deletedAt and
// deletedByUserId, so the table is also the history of who held what, and
// when. Only loadCaller reads it as permissions, and it skips those rows.
//
// The database keeps the rules:
// - the permission must be a row in `permission`
// - deleting the organization or the user removes their grants
// - someone holds each permission at most once at a time in an
//   organization (a partial unique index over rows not deleted)
@Entity('organization_grant')
@Index(['organizationId', 'userId', 'permission'], {
  unique: true,
  where: '"deleted_at" IS NULL',
})
@Index(['userId'])
export class OrganizationGrantEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({ type: 'uuid' })
  public organizationId: string;

  @Column({ type: 'uuid' })
  public userId: string;

  @Column({ type: 'varchar', length: 255 })
  public permission: string;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  // Who gave it; null when the system did (a migration, say)
  @Column({ type: 'uuid', nullable: true })
  public createdByUserId: string | null;

  @DeleteDateColumn({ type: 'timestamptz', nullable: true })
  public deletedAt: Date | null;

  // Who took it away; null while it's held, or when the system did
  @Column({ type: 'uuid', nullable: true })
  public deletedByUserId: string | null;

  @ManyToOne(() => OrganizationEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  public organization: OrganizationEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  public user: UserEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by_user_id' })
  public createdByUser: UserEntity | null;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'deleted_by_user_id' })
  public deletedByUser: UserEntity | null;

  @ManyToOne(() => PermissionEntity)
  @JoinColumn({ name: 'permission', referencedColumnName: 'name' })
  public permissionRow: PermissionEntity;
}
