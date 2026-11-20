import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsString,
  IsOptional,
  IsArray,
  IsUUID,
  IsBoolean,
  MinLength,
  MaxLength,
  IsNumber,
  Min,
  Max,
} from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { ToBoolean } from '../../../common/dto/transforms';

// A querystring with exactly one `inUserIntegrationIds=x` parses to a bare
// string, not a single-element array, under Nest's default query parser -
// only repeated keys (`inUserIntegrationIds=x&inUserIntegrationIds=y`)
// parse as an array. Normalize both shapes here so `@IsArray()` below
// doesn't reject the single-value case with "must be an array".
const toArray = ({ value }: { value: unknown }): unknown =>
  value === undefined || Array.isArray(value) ? value : [value];

export class SearchReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiProperty({
    description: 'Search query string for full-text search',
    type: String,
    example: 'meeting notes',
    required: true,
    minLength: 1,
    maxLength: 500,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  public q: string;

  @ApiPropertyOptional({
    description: 'User integration IDs to include in the filtered results',
    type: [String],
    example: ['123e4567-e89b-12d3-a456-426614174000'],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  public inUserIntegrationIds?: string[];

  @ApiPropertyOptional({
    description: 'User integration IDs to exclude from the filtered results',
    type: [String],
    example: ['123e4567-e89b-12d3-a456-426614174000'],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  public ninUserIntegrationIds?: string[];

  // Deliberately not a SearchEngine value - embedding_config rows are
  // dynamic and user-created, not a fixed enum. Additive on top of the
  // always-on text engines: omit for text-only, pass to merge in one or
  // more vector searches alongside BM25. See
  // plans/advanced-search-vector-embeddings.md "Search flow".
  @ApiPropertyOptional({
    description:
      'Embedding config ID to run vector (kNN) search against, merged with the text search results. Omit for text-only search.',
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsOptional()
  @IsUUID('4')
  public embeddingConfigId?: string;

  // Optional reranker applied as the final stage over the fused candidates.
  // Accepted on both /search and /search/rag (which extends this DTO);
  // omit for no reranking. On /search/rag the config's topN also sets
  // how many top passages the summary is built from (see
  // SearchService.searchForRag).
  @ApiPropertyOptional({
    description:
      'Rerank config to apply as the final stage over the fused search results. Omit for no reranking.',
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsOptional()
  @IsUUID('4')
  public rerankConfigId?: string;

  // Off by default - see SearchReadManyInput.debug in search.service.ts
  // for why this isn't free to always compute (a vector search's raw
  // request includes the full query embedding array).
  @ApiPropertyOptional({
    description:
      'When true, include a `debug` field in the response with the raw, unfiltered query sent to each engine/vector index, plus a summary of what actually ran and how results were merged',
    type: Boolean,
    example: false,
  })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  public debug?: boolean;
}

// Everything that defines a saved search (qpjOXRxe): the search params plus
// the summary/agent/citation selections. The body of POST /v1/search-query is
// this minus paging and debug (SearchQueryCreateOneBodyDTO). Kept off
// SearchReadManyQueryDTO, which the MCP search tool also uses, since MCP
// searches have no summary/agent configs.
export class SearchRecordedQueryDTO extends SearchReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description:
      "RAG config whose model writes this search's summary (GET /v1/search/rag). Without one, the search can never have a summary.",
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsOptional()
  @IsUUID('4')
  public ragConfigId?: string;

  @ApiPropertyOptional({
    description:
      'Agent config that answers this search (GET /v1/search/agent). Without one, the search can never have an agent answer.',
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsOptional()
  @IsUUID('4')
  public agentConfigId?: string;

  @ApiPropertyOptional({
    description:
      'Citation config that scores the summary and agent sources for attribution. Omit for no citations.',
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsOptional()
  @IsUUID('4')
  public citationConfigId?: string;
}

// GET /search/results (qpjOXRxe) - runs a saved search. Everything that
// defines the search (q, filters, configs) comes from the search_query row;
// only the page (skip/limit) and the per-request debug flag are passed here,
// since paging is a view of the same search, not a new one.
export class SearchResultsQueryDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    description: 'Id of the saved search to run (from POST /v1/search-query).',
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
    required: true,
  })
  @IsUUID('4')
  public searchQueryId: string;

  @ApiPropertyOptional({
    description: 'The number of results to skip.',
    type: Number,
    default: 0,
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  public skip?: number = 0;

  @ApiPropertyOptional({
    description: 'The number of results to return.',
    type: Number,
    default: 10,
  })
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(100)
  @Type(() => Number)
  public limit?: number = 10;

  @ApiPropertyOptional({
    description:
      'When true, include a `debug` field with the raw query sent to each engine.',
    type: Boolean,
    example: false,
  })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  public debug?: boolean;
}

// GET /search/rag (qpjOXRxe) - only the saved search's id. q, filters and
// the rag/citation/rerank/embedding configs all come from the search_query
// row, so a summary can't disagree with the search it belongs to.
export class SearchRagQueryDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    description:
      'Id of the saved search to summarize (from POST /v1/search-query). The search must have been created with a ragConfigId.',
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
    required: true,
  })
  @IsUUID('4')
  public searchQueryId: string;
}

// GET /search/agent (qpjOXRxe) - only the saved search's id. q, filters and
// the agent/citation/embedding/rerank configs all come from the search_query
// row. The agent decides its own search strategy through its MCP tool calls;
// the saved filters are injected into every one of them.
export class AgentSearchQueryDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    description:
      'Id of the saved search to answer (from POST /v1/search-query). The search must have been created with an agentConfigId.',
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
    required: true,
  })
  @IsUUID('4')
  public searchQueryId: string;
}
