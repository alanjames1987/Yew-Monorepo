import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsArray, IsIn } from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

const TASK_STATUSES = [
  'queued',
  'active',
  'completed',
  'failed',
  'stalled',
] as const;

export class TaskReadManyQueryDTO extends BaseReadManyQueryDTO {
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
  @IsArray()
  @IsIn(TASK_STATUSES, { each: true })
  public inStatuses?: string[];

  @ApiPropertyOptional({
    description: 'Integration domains to include in the filtered results',
    type: [String],
    example: ['gmail', 'crawler'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  public inIntegrationDomains?: string[];

  @ApiPropertyOptional({
    description: 'Integration domains to exclude from the filtered results',
    type: [String],
    example: ['ftp'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  public ninIntegrationDomains?: string[];
}
