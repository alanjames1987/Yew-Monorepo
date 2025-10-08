import { ApiPropertyOptional } from '@nestjs/swagger';

import { FilterQuery } from 'mongoose';

import { IsArray, IsOptional, IsMongoId } from 'class-validator';

// system libs

import { BaseReadManyQueryDTO } from '../../../dto/requests';

import { BaseReadManyResponseDTO } from '../../../dto/responses';

export class SessionReadManyQueryDTO extends BaseReadManyQueryDTO {
  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description: 'userIds to include in the filtered results.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  inUserIds: string[];

  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description: 'userIds to exclude from the filtered results.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  ninUserIds: string[];

  get filterQuery(): any {
    const filterQuery: FilterQuery<any> = super.filterQuery;

    if (Array.isArray(this.inUserIds) && this.inUserIds.length > 0) {
      filterQuery.userId = { $in: this.inUserIds };
    }

    if (Array.isArray(this.ninUserIds) && this.ninUserIds.length > 0) {
      filterQuery.userId = { $nin: this.ninUserIds };
    }

    return filterQuery;
  }
}

export class SessionReadManyResponseDTO extends BaseReadManyResponseDTO {
  public operation: string = 'readMany.session';
}
