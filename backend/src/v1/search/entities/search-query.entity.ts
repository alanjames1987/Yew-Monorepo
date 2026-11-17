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

// Where a recorded search originated. 'api' = the REST GET /v1/search
// endpoint; 'mcp' = the MCP search tool. Set at each entry point before the
// query reaches SearchQueryService (see qlzkg7F8). The const array is the
// single source of truth, reused for readMany's inSources/ninSources
// validation so the allowed values can't drift from this type.
export const SEARCH_QUERY_SOURCES = ['api', 'mcp'] as const;
export type SearchQuerySource = (typeof SEARCH_QUERY_SOURCES)[number];

@Entity('search_query')
@Index(['userId'])
@Index(['createdAt'])
export class SearchQueryEntity {
  @PrimaryGeneratedColumn('uuid')
  public id: string;

  @Column({
    type: 'uuid',
  })
  public userId: string;

  @Column({
    type: 'jsonb',
  })
  public query: Record<string, any>;

  // First-class, queryable origin marker (vs. burying it in the query jsonb).
  @Column({
    type: 'varchar',
    length: 20,
  })
  public source: SearchQuerySource;

  @CreateDateColumn({ type: 'timestamptz' })
  public createdAt: Date;

  // Relations
  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: 'user_id' })
  user: UserEntity;
}
