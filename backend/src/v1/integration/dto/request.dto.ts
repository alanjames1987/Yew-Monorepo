import { ApiPropertyOptional } from '@nestjs/swagger';

import { IsString, IsOptional, IsArray } from 'class-validator';

// system libs

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

export class IntegrationReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description: 'Search query to filter integrations by name or description',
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
