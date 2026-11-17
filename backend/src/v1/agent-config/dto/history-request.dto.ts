import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsArray, IsOptional, IsUUID } from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

// A querystring with exactly one `inAgentConfigIds=x` parses to a bare string,
// not a single-element array, under Nest's default query parser - normalize
// both shapes so `@IsArray()` doesn't reject the single-value case. Same
// helper the search-query history DTO uses for its own in* filters.
const toArray = ({ value }: { value: unknown }): unknown =>
  value === undefined || Array.isArray(value) ? value : [value];

// Read-only history list, scoped to the caller's own rows in the service.
// Adds the standard in* array filter on the parent agent_config_id on top of
// the base pagination/date filters.
export class AgentConfigHistoryReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description: 'Only include snapshots for these agent config ids.',
    type: [String],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  public inAgentConfigIds?: string[];
}
