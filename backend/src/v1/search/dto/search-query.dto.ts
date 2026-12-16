import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsArray, IsIn, IsUUID } from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import {
  BaseCreateOneResponseDTO,
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
} from '../../../common/dto/responses';
import { SearchRecordedQueryDTO } from './request.dto';
import {
  SEARCH_QUERY_SOURCES,
  SearchQuerySource,
  StoredSearchQuery,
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

  // Only this person's: the account pages pass the signed-in user, since an
  // admin's grants also reach other people's
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsUUID()
  public userId?: string;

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
  public query: StoredSearchQuery;

  @ApiProperty({
    enum: SEARCH_QUERY_SOURCES,
    description: 'Where the search originated: the REST API or the MCP tool.',
  })
  public source: SearchQuerySource;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'The search that caused this one, e.g. the user search an agent made this MCP search for. Null for user searches.',
  })
  public parentSearchQueryId: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      "Address the search came from. For searches made through a server on its visitors' behalf (an API key sending X-Forwarded-For), the visitor's address. Null for searches from before this was recorded.",
  })
  public ipAddress: string | null;

  @ApiProperty({ type: Date })
  public createdAt: Date;
}

// POST /v1/search-query - starts the search chain (qpjOXRxe). Every field
// that defines a search: q, the filters, and every config id. A change to
// any of them is a new search; pagination (skip/limit) is not part of a
// search, so it's left off, as is the per-request debug flag. OmitType keeps
// the same validators/transforms as the search params, so a stored search
// is exactly what the search pipeline expects.
export class SearchQueryCreateOneBodyDTO extends OmitType(
  SearchRecordedQueryDTO,
  ['skip', 'limit', 'debug'] as const,
) {}

export class SearchQueryCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'searchQuery.createOne';
  }

  @ApiProperty({ type: SearchQueryResult })
  public result: SearchQueryResult;
}

export class SearchQueryReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'searchQuery.readMany';
  }

  @ApiProperty({ type: [SearchQueryResult] })
  public results: SearchQueryResult[];
}

export class SearchQueryReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'searchQuery.readOne';
  }

  @ApiProperty({ type: SearchQueryResult })
  public result: SearchQueryResult;
}
