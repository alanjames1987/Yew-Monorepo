import { ApiPropertyOptional } from '@nestjs/swagger';

import { FilterQuery } from 'mongoose';

import { IsArray, IsEmail, IsOptional } from 'class-validator';

// system libs

import { BaseReadManyQueryDTO } from '../../../dto/requests';

import { BaseReadManyResponseDTO } from '../../../dto/responses';

// schemas

import { UserEntity } from '../entities/user.entity';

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

  constructor(value: any) {
    super(value);

    if (value.results) {
      // remove the password from the response
      const results = value.results.map((result: UserEntity) => {
        const safe = JSON.parse(JSON.stringify(result));
        delete safe.password;
        return safe;
      });
      this.results = results;
    }
  }
}
