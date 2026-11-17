import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsArray, IsIn } from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { BaseReadManyResponseDTO } from '../../../common/dto/responses';
import {
  SEARCH_QUERY_SOURCES,
  SearchQuerySource,
} from '../entities/search-query.entity';

// A querystring with exactly one `inSources=x` parses to a bare string, not a
// single-element array, under Nest's default query parser - normalize both
// shapes so `@IsArray()` doesn't reject the single-value case. Same helper
// the search DTO uses for its own in*/nin* filters (request.dto.ts).
const toArray = ({ value }: { value: unknown }): unknown =>
  value === undefined || Array.isArray(value) ? value : [value];

// Scoped to the caller's own queries in the service. Supports the standard
// in*/nin* array-filter pattern on `source` (api/mcp) even though it's
// currently only two values - keeping the convention uniform (see qlzkg7F8).
export class SearchQueryReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description: 'Only include queries from these sources',
    type: [String],
    enum: SEARCH_QUERY_SOURCES,
    example: ['mcp'],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsIn([...SEARCH_QUERY_SOURCES], { each: true })
  public inSources?: SearchQuerySource[];

  @ApiPropertyOptional({
    description: 'Exclude queries from these sources',
    type: [String],
    enum: SEARCH_QUERY_SOURCES,
    example: ['api'],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsIn([...SEARCH_QUERY_SOURCES], { each: true })
  public ninSources?: SearchQuerySource[];
}

export class SearchQueryResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({
    type: Object,
    description:
      'The recorded query parameters (q plus any filters) as they were submitted.',
  })
  public query: Record<string, any>;

  @ApiProperty({
    enum: SEARCH_QUERY_SOURCES,
    description: 'Where the search originated: the REST API or the MCP tool.',
  })
  public source: SearchQuerySource;

  @ApiProperty({ type: Date })
  public createdAt: Date;
}

export class SearchQueryReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'searchQuery.readMany';
  }

  @ApiProperty({ type: [SearchQueryResult] })
  public results: SearchQueryResult[];
}
