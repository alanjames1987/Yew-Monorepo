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

import { OrganizationUserEntity } from '../../organization-user/entities/organization-user.entity';

// A group of people.
//
// Every organization has exactly one owner (Trello KN5RHk0D). Owning it
// gives no permissions: those come only from teams, and running it means
// being on a team holding `*`, like Admins (Trello 8rgMr2wW). The owner must be a member: a composite foreign key to
// organization_user enforces it, and refuses removing the owner's
// membership. It is deferred to the end of the transaction, so an
// organization and its owner's membership can be inserted together.
//
// Rows are deleted for real, not soft-deleted: the foreign keys cascade to
// the organization's teams and memberships (never to the users).
@Entity('organization')
@Index(['isDefault'], { unique: true, where: '"is_default"' })
@Index(['ownerUserId'])
export class OrganizationEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({ type: 'varchar', length: 255 })
  public name: string;

  // The organization every new account joins. Exactly one, and it can't be
  // deleted. A flag rather than a name match, so it can be renamed.
  @Column({ type: 'boolean', default: false })
  public isDefault: boolean;

  @Column({ type: 'uuid' })
  public ownerUserId: string;

  @ManyToOne(() => OrganizationUserEntity, {
    onDelete: 'RESTRICT',
    deferrable: 'INITIALLY DEFERRED',
  })
  @JoinColumn([
    { name: 'id', referencedColumnName: 'organizationId' },
    { name: 'owner_user_id', referencedColumnName: 'userId' },
  ])
  public ownerMembership: OrganizationUserEntity;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;
}
