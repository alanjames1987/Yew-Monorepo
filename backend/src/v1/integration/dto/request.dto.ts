import { ApiPropertyOptional } from '@nestjs/swagger';

import { IsString, IsOptional, IsArray, IsIn } from 'class-validator';

// system libs

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { INTEGRATION_SORT_KEYS } from '../integration.service';

export class IntegrationReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description:
      'What to sort on. Without it, integrations are sorted by name, A to Z.',
    enum: INTEGRATION_SORT_KEYS,
  })
  @IsOptional()
  @IsIn(INTEGRATION_SORT_KEYS)
  public sortKey?: string;

  @ApiPropertyOptional({
    description:
      'Search query to filter integrations by name, description, domain or keyword',
    example: 'gmail',
  })
  @IsOptional()
  @IsString()
  public q?: string;

  @ApiPropertyOptional({
    description: 'Integration domains to include in the filtered results',
    type: [String],
    example: ['gmail', 'slack'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  public inDomains?: string[];

  @ApiPropertyOptional({
    description: 'Integration domains to exclude from the filtered results',
    type: [String],
    example: ['ftp'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  public ninDomains?: string[];
}
