import { ApiPropertyOptional } from '@nestjs/swagger';

import { IsString, IsOptional } from 'class-validator';

import { FilterQuery } from 'mongoose';

// system libs

import { BaseReadManyQueryDTO } from '../../../dto/requests';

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

  public get filterQuery(): any {
    const filterQuery: FilterQuery<any> = super.filterQuery;

    if (this.q) {
      filterQuery.q = this.q;
    }

    return filterQuery;
  }
}
