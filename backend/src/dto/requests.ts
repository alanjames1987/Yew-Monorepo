import { ApiPropertyOptional } from '@nestjs/swagger';

import { Type } from 'class-transformer';

import { FilterQuery } from 'mongoose';

import {
  IsArray,
  IsDate,
  IsNumber,
  IsOptional,
  Min,
  Max,
  IsMongoId,
  IsIn,
} from 'class-validator';

import { SORT_VALUE_OPTIONS } from './enums';

import { ToSort, ToDate } from './transforms';

// TODO: possibly extend the base Express Request class
export class BaseRequest {
  constructor(value: any) {
    Object.assign(this, value);
  }

  // this property is used to track each request uniquely for logging
  public requestId: string;

  // this property is used to track the time APIs take to run for logging
  public start: Date;

  // this property is attached to the request by express-session
  public session: any;

  // this property is attached to the request by AuthorizationGuard
  public user: any;

  // these properties are attached by TracingInterceptor for distributed tracing
  public traceId?: string;
  public spanId?: string;
}

export class BaseReadManyQueryDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description: 'ids to include in the filtered results.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  public inIds?: string[];

  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description: 'ids to exclude from the filtered results.',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({
    each: true,
  })
  public ninIds?: string[];

  @ApiPropertyOptional({
    description: 'The amount of records to skip.',
    type: 'integer',
    default: 0,
    minimum: 0,
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  public skip? = 0;

  @ApiPropertyOptional({
    description: 'The amount of records to return.',
    type: 'integer',
    default: 10,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(100)
  @Type(() => Number)
  public limit? = 10;

  @ApiPropertyOptional({
    description: 'The property to sort the records on.',
  })
  @IsOptional()
  public sortKey?: string;

  @ApiPropertyOptional({
    description: 'The direction of sorting the results.',
    enum: SORT_VALUE_OPTIONS,
  })
  @IsOptional()
  @ToSort()
  @IsIn(SORT_VALUE_OPTIONS)
  public sortValue?: string;

  @ApiPropertyOptional({
    description: 'Earliest date in the createdAt date filter range.',
  })
  @IsOptional()
  @IsDate()
  @ToDate()
  public createdAtFrom?: Date;

  @ApiPropertyOptional({
    description: 'Latest date in the createdAt date filter range.',
  })
  @IsOptional()
  @IsDate()
  @ToDate()
  public createdAtTo?: Date;

  @ApiPropertyOptional({
    description: 'Earliest date in the updatedAt date filter range.',
  })
  @IsOptional()
  @IsDate()
  @ToDate()
  public updatedAtFrom?: Date;

  @ApiPropertyOptional({
    description: 'Latest date in the updatedAt date filter range.',
  })
  @IsOptional()
  @IsDate()
  @ToDate()
  public updatedAtTo?: Date;

  public get filter(): any {
    const filter: FilterQuery<any> = {};

    if (Array.isArray(this.inIds) && this.inIds.length > 0) {
      filter._id = { $in: this.inIds };
    }

    if (Array.isArray(this.ninIds) && this.ninIds.length > 0) {
      filter._id = { $nin: this.ninIds };
    }

    if (this.createdAtFrom || this.createdAtTo) {
      filter.createdAt = {};
      if (this.createdAtFrom) {
        filter.createdAt['$gte'] = this.createdAtFrom;
      }
      if (this.createdAtTo) {
        filter.createdAt['$lte'] = this.createdAtTo;
      }
    }

    if (this.updatedAtFrom || this.updatedAtTo) {
      filter.updatedAt = {};
      if (this.updatedAtFrom) {
        filter.updatedAt['$gte'] = this.updatedAtFrom;
      }
      if (this.updatedAtTo) {
        filter.updatedAt['$lte'] = this.updatedAtTo;
      }
    }

    return filter;
  }

  public get sortQuery(): any {
    if (this.sortKey && this.sortValue) {
      const sortQuery = {};
      sortQuery[this.sortKey] = this.sortValue;
      return sortQuery;
    } else {
      return null;
    }
  }
}
