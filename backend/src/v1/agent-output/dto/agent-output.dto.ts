import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsArray, IsOptional, IsUUID } from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { BaseReadManyResponseDTO } from '../../../common/dto/responses';

// A querystring with exactly one `inSearchQueryIds=x` parses to a bare string,
// not a single-element array, under Nest's default query parser - normalize
// both shapes so `@IsArray()` doesn't reject the single-value case. Same
// helper the search-query DTO uses for its own in*/nin* filters.
const toArray = ({ value }: { value: unknown }): unknown =>
  value === undefined || Array.isArray(value) ? value : [value];

// Read-only list, scoped to the caller's own rows in the service. Adds the
// standard in* array filter on search_query_id on top of the base
// pagination/date filters.
export class AgentOutputReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description: 'Only include agent outputs for these search query ids.',
    type: [String],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  public inSearchQueryIds?: string[];
}

export class AgentOutputResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public searchQueryId: string;

  @ApiProperty({ type: String })
  public agentConfigId: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The generated answer text. Null while the output is still being produced (claimed but not yet completed).',
  })
  public output: string | null;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

export class AgentOutputReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'agentOutput.readMany';
  }

  @ApiProperty({ type: [AgentOutputResult] })
  public results: AgentOutputResult[];
}
