import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

// A user's personal settings - a singleton row per user (one-to-one),
// lazily created the first time it's read or written. Today it holds the
// user's default config selections: which config the search pipeline falls
// back to when a request doesn't name one, one column per config type
// (embedding/rag/agent/rerank/citation).
//
// Each default_*_config_id is a real FK to its config table with ON DELETE
// SET NULL (defined in the migration, not here - the config entities are
// kept flat and relation-free, same as their user_id columns). So deleting
// a config that happens to be someone's default clears the pointer
// automatically rather than leaving a dangling reference or blocking the
// delete. FK-NO-ACTION (as the oauth tables use) would instead block the
// delete, which is wrong for a default pointer - it should yield, not veto.
//
// Deliberately separate from the user table, which stays purely for
// authentication: preference churn and FKs out to config tables don't
// belong on the hot auth row. When companies/permissions land, a
// company-level equivalent sits alongside this and the "effective config"
// resolution gains a company tier; this table stays user-scoped.
@Entity('user_setting')
@Index('IDX_user_setting_organization_id', ['organizationId'])
@Index(
  'UQ_user_setting_user_id_organization_id',
  ['userId', 'organizationId'],
  {
    unique: true,
  },
)
export class UserSettingEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  // The organization this belongs to (Trello ejNdM3Ei)
  @Column({ type: 'uuid' })
  public organizationId: string;

  // Whose settings these are: one row per user in each organization they're
  // in, since the defaults point at that organization's configs
  @Column({ type: 'uuid' })
  public userId: string;

  // The embedding config vector SEARCH uses when a request omits one - not
  // indexing (which configs embed an integration's content is decided by
  // user_integration_embedding_config links, and embedding_config.
  // always_apply for new integrations). A single value even though search
  // can query multiple spaces at once - "the default" is naturally one.
  // FK -> embedding_config(id) SET NULL.
  @Column({ type: 'uuid', nullable: true })
  public defaultSearchEmbeddingConfigId: string | null;

  // The rag config the summary pipeline uses when a request omits one.
  // FK -> rag_config(id) ON DELETE SET NULL (see migration).
  @Column({ type: 'uuid', nullable: true })
  public defaultRagConfigId: string | null;

  // The agent config the agent pipeline uses when a request omits one.
  // FK -> agent_config(id) ON DELETE SET NULL (see migration).
  @Column({ type: 'uuid', nullable: true })
  public defaultAgentConfigId: string | null;

  // The rerank config search/summary/agent use when a request omits one.
  // FK -> rerank_config(id) ON DELETE SET NULL (see migration).
  @Column({ type: 'uuid', nullable: true })
  public defaultRerankConfigId: string | null;

  // The citation config the summary/agent citation stage uses when a
  // request omits one. FK -> citation_config(id) ON DELETE SET NULL.
  @Column({ type: 'uuid', nullable: true })
  public defaultCitationConfigId: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;
}
