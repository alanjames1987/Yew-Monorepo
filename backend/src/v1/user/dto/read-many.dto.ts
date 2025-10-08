import { ApiPropertyOptional } from '@nestjs/swagger';

import { FilterQuery } from 'mongoose';

import { IsArray, IsEmail, IsOptional } from 'class-validator';

// DTOs

import { BaseReadManyQueryDTO } from '../../../dto/requests';

import { BaseReadManyResponseDTO } from '../../../dto/responses';

// schemas

export class UserReadManyQueryDTO extends BaseReadManyQueryDTO {
  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description: 'emails to include in the filtered results.',
    example: ['test@test.com'],
  })
  @IsOptional()
  @IsArray()
  @IsEmail({}, { each: true })
  inEmails?: string[];

  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description: 'emails to exclude from the filtered results.',
    example: ['test@test.com'],
  })
  @IsOptional()
  @IsArray()
  @IsEmail({}, { each: true })
  ninEmails?: string[];

  get filterQuery(): any {
    const filterQuery: FilterQuery<any> = super.filterQuery;

    if (Array.isArray(this.inEmails) && this.inEmails.length > 0) {
      filterQuery.email = { $in: this.inEmails };
    }

    if (Array.isArray(this.ninEmails) && this.ninEmails.length > 0) {
      filterQuery.email = { $nin: this.ninEmails };
    }

    return filterQuery;
  }
}

export class UserReadManyResponseDTO extends BaseReadManyResponseDTO {
  operation: string = 'readMany.user';
}
