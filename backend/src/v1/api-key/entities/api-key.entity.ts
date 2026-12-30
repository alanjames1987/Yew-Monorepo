import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  Index,
} from 'typeorm';

// A user-scoped, long-lived API key (Trello TcetCGoM). The raw key is a UUID
// generated at creation and shown to the user exactly once; only a SHA-256
// digest is stored (`keyHash`, unique + indexed for an O(1) auth lookup) plus
// the key's last segment for a masked display. SHA-256 (not argon2) is the
// right choice here: the key is high-entropy and machine-generated, so a fast
// deterministic digest is needed to look a key up by itself, and a leaked
// digest still can't be reversed. There is no permissions/scope - the key
// authenticates as its owning user with the same access a session would grant.
@Entity('api_key')
@Index('IDX_api_key_organization_id', ['organizationId'])
@Index(['userId'])
export class ApiKeyEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  // The organization this belongs to (Trello ejNdM3Ei)
  @Column({ type: 'uuid' })
  public organizationId: string;

  @Column({ type: 'uuid' })
  public userId: string;

  // SHA-256 hex digest of the raw key (64 chars). Unique + indexed so auth can
  // resolve a presented key in one lookup. The raw key is never stored.
  @Column({ type: 'varchar', length: 64, unique: true })
  @Index()
  public keyHash: string;

  // The last segment of the UUID (the final hyphen-delimited group), kept for a
  // masked display like `########-####-####-####-fa68b1952fbe`.
  @Column({ type: 'varchar', length: 64 })
  public lastSegment: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  public name: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamptz' })
  public deletedAt: Date | null;
}
