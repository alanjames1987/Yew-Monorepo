import { ApiPropertyOptional } from '@nestjs/swagger';

import { IsString, IsOptional } from 'class-validator';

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
}
