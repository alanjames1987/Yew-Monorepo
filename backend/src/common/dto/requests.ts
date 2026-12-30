import type { UserCaller } from '../permission/caller';
import { ApiPropertyOptional } from '@nestjs/swagger';

import { Request } from 'express';

import { Type } from 'class-transformer';

import {
  IsArray,
  IsDate,
  IsNumber,
  IsOptional,
  Min,
  Max,
  IsUUID,
} from 'class-validator';

import { SORT_VALUE_OPTIONS } from './enums';

import { ToSort, ToDate } from './transforms';

export interface BaseRequest extends Request {
  // this property is used to track each request uniquely for logging
  requestId: string;

  // this property is used to track the time APIs take to run for logging
  start: Date;

  // this property is attached to the request by express-session
  session: any;

  // this property is attached to the request by AuthorizationGuard. Its id
  // is typed so it can't be passed where a Caller is expected.
  user: { id: string; [key: string]: any };

  // every permission the user holds, attached by GrantGuard
  grants?: string[];

  // who services act for: the user and their grants, attached by
  // AuthorizationGuard and McpAuthorizationGuard (Trello RF4uCiqn)
  caller?: UserCaller;

  // the organization the request asked to run in, from the organizationId
  // query parameter (OrganizationQueryMiddleware, Trello ejNdM3Ei)
  organizationId?: string;

  // these properties are attached by TracingInterceptor for distributed tracing
  traceId?: string;
  spanId?: string;

  // TODO: these are from the Express Request object
  // but the Request object is an interface
  // so extending it still causes an error
  // this should be fixed later
  ip: any;
  connection: any;
  get: any;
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
  @IsUUID('4', {
    each: true,
  })
  public inIds?: string[];

  // TODO: add a maximum size for this array
  @ApiPropertyOptional({
    description: 'ids to exclude from the filtered results.',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', {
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
  // ToSort() already validates against SORT_VALUE_OPTIONS and throws its
  // own BadRequestException for anything else (see transforms.ts) - it
  // also transforms the value to a number (1/-1) first. An @IsIn(
  // SORT_VALUE_OPTIONS) here ran after that transform and compared the
  // transformed number against the string whitelist, so it rejected
  // every legitimate value (1 !== '1') - confirmed live, every endpoint
  // using this base DTO 400'd on any real sortKey/sortValue pair.
  @ToSort()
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
}
