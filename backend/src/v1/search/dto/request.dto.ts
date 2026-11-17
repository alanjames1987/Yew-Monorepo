import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsString,
  IsOptional,
  IsArray,
  IsUUID,
  IsBoolean,
  MinLength,
  MaxLength,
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

// GET /search/rag - every GET /search parameter, plus the rag_config
// whose model writes the summary.
export class SearchRagQueryDTO extends SearchReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiProperty({
    description: 'RAG config whose model summarizes the search results',
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
    required: true,
  })
  @IsUUID('4')
  public ragConfigId: string;

  @ApiPropertyOptional({
    description:
      'Citation config: a cross-encoder that scores the summary sources for attribution. Omit for no citations.',
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsOptional()
  @IsUUID('4')
  public citationConfigId?: string;

  @ApiPropertyOptional({
    description:
      'Id of the search_query this generation belongs to. When present, the rag output is recorded against it (rag_output).',
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsOptional()
  @IsUUID('4')
  public searchQueryId?: string;
}

// GET /search/agent - deliberately NOT extending SearchReadManyQueryDTO.
// The agent decides its own search strategy via its own MCP tool calls,
// so sortKey/sortValue/embeddingConfigId/debug/skip/limit (REST-layer
// and vector-search mechanics the agent's MCP `search` tool doesn't even
// expose) don't apply here - only `q` plus the scope filters that map
// directly onto what that tool accepts. See Trello card uiO3yWuw for the
// full design history.
export class AgentSearchQueryDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    description: "The user's natural-language question for the agent",
    type: String,
    example: 'When was my last email from Scott Axel?',
    required: true,
    minLength: 1,
    maxLength: 500,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  public q: string;

  @ApiProperty({
    description:
      'Agent config whose model and tool-call budget runs this query',
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
    required: true,
  })
  @IsUUID('4')
  public agentConfigId: string;

  @ApiPropertyOptional({
    description:
      'Content ids to restrict the agent to - threaded through to its own MCP search calls',
    type: [String],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  public inIds?: string[];

  @ApiPropertyOptional({
    description:
      "Content ids to exclude - threaded through to the agent's own MCP search calls",
    type: [String],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  public ninIds?: string[];

  @ApiPropertyOptional({
    description:
      'User integration ids to restrict the agent to - threaded through to its own MCP search calls',
    type: [String],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  public inUserIntegrationIds?: string[];

  @ApiPropertyOptional({
    description:
      "User integration ids to exclude - threaded through to the agent's own MCP search calls",
    type: [String],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  public ninUserIntegrationIds?: string[];

  @ApiPropertyOptional({
    description:
      "Embedding config id for vector (kNN) search - passed through to the agent's own MCP search tool calls",
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsOptional()
  @IsUUID('4')
  public embeddingConfigId?: string;

  // Optional reranker. Accepted but not yet applied (threaded to the service
  // for the later rerank-integration step).
  @ApiPropertyOptional({
    description:
      'Rerank config to apply as the final stage over the agent search results. Omit for no reranking.',
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsOptional()
  @IsUUID('4')
  public rerankConfigId?: string;

  @ApiPropertyOptional({
    description:
      'Citation config: a cross-encoder that scores the agent sources for attribution. Omit for no citations.',
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsOptional()
  @IsUUID('4')
  public citationConfigId?: string;

  @ApiPropertyOptional({
    description:
      'Id of the search_query this generation belongs to. When present, the agent output is recorded against it (agent_output).',
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsOptional()
  @IsUUID('4')
  public searchQueryId?: string;
}
