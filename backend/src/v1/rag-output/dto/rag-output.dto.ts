import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsArray, IsUUID } from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { BaseReadManyResponseDTO } from '../../../common/dto/responses';

// A querystring with exactly one `inSearchQueryIds=x` parses to a bare string,
// not a single-element array, under Nest's default query parser - normalize
// both shapes so `@IsArray()` doesn't reject the single-value case. Same
// helper the search-query DTO uses for its own in*/nin* filters.
const toArray = ({ value }: { value: unknown }): unknown =>
  value === undefined || Array.isArray(value) ? value : [value];

// Scoped to the caller's own rag_outputs in the service. Supports the standard
// in* array-filter pattern on search_query_id.
export class RagOutputReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description: 'Only include rag outputs for these search queries',
    type: [String],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  public inSearchQueryIds?: string[];
}

export class RagOutputResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public searchQueryId: string;

  @ApiProperty({ type: String })
  public ragConfigId: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The generated RAG summary. Null while the output is still being produced (claim row).',
  })
  public output: string | null;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

export class RagOutputReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'ragOutput.readMany';
  }

  @ApiProperty({ type: [RagOutputResult] })
  public results: RagOutputResult[];
}
