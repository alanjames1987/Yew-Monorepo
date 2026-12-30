import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { SearchQueryEntity } from '../../search/entities/search-query.entity';
import { RagConfigEntity } from '../../rag-config/entities/rag-config.entity';
import type { CitedSource } from '../../search/search-rag.service';

// The generated RAG summary for a single search (Trello 5z1xohjf). Follows a
// create-first / update-last lifecycle: a claim row is inserted up front with
// `output` NULL (the search is recorded, the answer isn't ready yet), then the
// same row is filled in once the RAG summary finishes. Exactly one rag_output
// per search_query is allowed - enforced by a UNIQUE index on search_query_id
// (one summary per search). Both the search_query and rag_config FKs are
// ON DELETE CASCADE, so a deleted search or config takes its summary with it.
// user_id is carried down from the parent search_query (cascade-FK rule).
@Entity('rag_output')
@Index('IDX_rag_output_organization_id', ['organizationId'])
@Index(['userId'])
export class RagOutputEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  // The organization this belongs to (Trello ejNdM3Ei)
  @Column({ type: 'uuid' })
  public organizationId: string;

  // Whose summary this is - carried down from the parent search_query.
  @Column({ type: 'uuid' })
  public userId: string;

  // The search this summary answers. Unique - one rag_output per search_query.
  @Column({ type: 'uuid' })
  @Index({ unique: true })
  public searchQueryId: string;

  // The RAG config that generated (or will generate) the summary.
  @Column({ type: 'uuid' })
  public ragConfigId: string;

  // The generated summary. NULL on the initial claim row, filled in by
  // complete() once the RAG summary is ready.
  @Column({ type: 'text', nullable: true })
  public output: string | null;

  // The 'done' event's status ("processed from 12 results") and cited
  // sources, kept so a stored summary replays exactly (qpjOXRxe). Null on a
  // claim row and on rows written before they were added.
  @Column({ type: 'varchar', length: 100, nullable: true })
  public status: string | null;

  @Column({ type: 'jsonb', nullable: true })
  public sources: CitedSource[] | null;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  public updatedAt: Date;

  // Relations

  @ManyToOne(() => SearchQueryEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'search_query_id' })
  searchQuery: SearchQueryEntity;

  @ManyToOne(() => RagConfigEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'rag_config_id' })
  ragConfig: RagConfigEntity;
}
