import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsArray, IsOptional, IsUUID } from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

// A querystring with exactly one `inRagConfigIds=x` parses to a bare string,
// not a single-element array, under Nest's default query parser - normalize
// both shapes so `@IsArray()` doesn't reject the single-value case. Same
// helper the search-query DTO uses for its own in*/nin* filters.
const toArray = ({ value }: { value: unknown }): unknown =>
  value === undefined || Array.isArray(value) ? value : [value];

// Scoped to the caller's own history in the service. Supports the standard
// pagination/date filters from the base plus in*/nin* array filters on the
// parent rag_config.
export class RagConfigHistoryReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description: 'Only include snapshots belonging to these rag_config ids.',
    type: [String],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  public inRagConfigIds?: string[];

  @ApiPropertyOptional({
    description: 'Exclude snapshots belonging to these rag_config ids.',
    type: [String],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  public ninRagConfigIds?: string[];
}
