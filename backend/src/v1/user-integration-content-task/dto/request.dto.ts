import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsArray, IsIn } from 'class-validator';
import { Transform } from 'class-transformer';

// A single query value (?inStatuses=active) arrives as a string, not an array,
// so coerce it before @IsArray validates. Repeated params (?inStatuses=a&
// inStatuses=b) already arrive as an array and pass through unchanged.
const toArray = ({ value }: { value: unknown }) =>
  value === undefined ? value : Array.isArray(value) ? value : [value];

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

const TASK_STATUSES = [
  'queued',
  'active',
  'completed',
  'failed',
  'stalled',
] as const;

export class UserIntegrationContentTaskReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description:
      'Statuses to include (e.g. the live view sends queued+active).',
    type: [String],
    enum: TASK_STATUSES,
    example: ['queued', 'active'],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsIn(TASK_STATUSES, { each: true })
  public inStatuses?: string[];

  @ApiPropertyOptional({
    description: 'Integration domains to include in the filtered results',
    type: [String],
    example: ['gmail', 'crawler'],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsString({ each: true })
  public inIntegrationDomains?: string[];

  @ApiPropertyOptional({
    description: 'Integration domains to exclude from the filtered results',
    type: [String],
    example: ['ftp'],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsString({ each: true })
  public ninIntegrationDomains?: string[];

  @ApiPropertyOptional({
    description:
      'Specific user-integration ids to include (filter tasks to these integrations).',
    type: [String],
    example: ['123e4567-e89b-12d3-a456-426614174000'],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsString({ each: true })
  public inUserIntegrationIds?: string[];
}
