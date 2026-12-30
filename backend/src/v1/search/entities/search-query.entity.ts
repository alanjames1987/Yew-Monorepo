import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { UserEntity } from '../../user/entities/user.entity';

// Where a recorded search originated. 'api' = the REST API
// (POST /v1/search-query, qpjOXRxe); 'mcp' = the MCP search tool. Set at each entry point before the
// query reaches SearchQueryService (see qlzkg7F8). The const array is the
// single source of truth, reused for readMany's inSources/ninSources
// validation so the allowed values can't drift from this type.
export const SEARCH_QUERY_SOURCES = ['api', 'mcp'] as const;
export type SearchQuerySource = (typeof SEARCH_QUERY_SOURCES)[number];

/**
 * A search's parameters as saved in `query` (jsonb). Dates go in as Dates
 * and come back as ISO strings (see searchInputFromQuery).
 */
export interface StoredSearchQuery {
  q?: string;
  skip?: number;
  limit?: number;
  inIds?: string[];
  ninIds?: string[];
  sortKey?: string;
  sortValue?: string | number;
  createdAtFrom?: Date | string;
  createdAtTo?: Date | string;
  updatedAtFrom?: Date | string;
  updatedAtTo?: Date | string;
  inUserIntegrationIds?: string[];
  ninUserIntegrationIds?: string[];
  embeddingConfigId?: string;
  rerankConfigId?: string;
  ragConfigId?: string;
  agentConfigId?: string;
  citationConfigId?: string;
}

/** One of the first results a search returned, in rank order. */
export interface SearchQueryTopResult {
  contentId: string;
  integrationDomain: string;
  rank: number;
}

@Entity('search_query')
@Index('IDX_search_query_organization_id', ['organizationId'])
@Index('IDX_search_query_organization_id_created_at', [
  'organizationId',
  'createdAt',
])
@Index('IDX_search_query_organization_id_user_id', ['organizationId', 'userId'])
@Index(['userId'])
@Index(['createdAt'])
export class SearchQueryEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  // The organization this belongs to (Trello ejNdM3Ei)
  @Column({ type: 'uuid' })
  public organizationId: string;

  @Column({
    type: 'uuid',
  })
  public userId: string;

  @Column({
    type: 'jsonb',
  })
  public query: StoredSearchQuery;

  // First-class, queryable origin marker (vs. burying it in the query jsonb).
  @Column({
    type: 'varchar',
    length: 20,
  })
  public source: SearchQuerySource;

  // The first (up to) 10 results this search returned, in rank order, kept so
  // the results can be reprocessed or correlated later without re-running the
  // search (ddB2QGJ2). Null for searches recorded before this was added.
  // Each entry: { contentId, integrationDomain, rank }.
  @Column({
    type: 'jsonb',
    nullable: true,
  })
  public topResults: SearchQueryTopResult[] | null;

  // The search that caused this one, e.g. the user search an agent's MCP
  // searches were made for (qpjOXRxe). Null for user searches and for
  // outside MCP clients.
  @Column({
    type: 'uuid',
    nullable: true,
  })
  public parentSearchQueryId: string | null;

  // Address the search came from (req.ip). Behind Traefik that's the
  // client's real address (main.ts trusts one proxy hop); for a server
  // calling on its visitors' behalf with an API key (answers.canknowpy.com)
  // it's the visitor address that server forwards in X-Forwarded-For. Only
  // the search's owner sees it (the API is user-scoped). Null for rows from
  // before this column.
  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  public ipAddress: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  // Relations
  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: 'user_id' })
  user: UserEntity;

  @ManyToOne(() => SearchQueryEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'parent_search_query_id' })
  parentSearchQuery: SearchQueryEntity | null;
}
