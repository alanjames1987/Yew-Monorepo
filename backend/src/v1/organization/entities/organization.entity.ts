import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

// A group of people. Being in one does nothing yet (Trello j6DdErcE).
//
// Rows are deleted for real, not soft-deleted: the foreign keys cascade to
// the organization's teams and memberships (never to the users).
@Entity('organization')
@Index(['isDefault'], { unique: true, where: '"is_default"' })
export class OrganizationEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({ type: 'varchar', length: 255 })
  public name: string;

  // The organization every new account joins. Exactly one, and it can't be
  // deleted. A flag rather than a name match, so it can be renamed.
  @Column({ type: 'boolean', default: false })
  public isDefault: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;
}
