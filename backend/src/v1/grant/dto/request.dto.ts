import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsIn, IsOptional, IsUUID } from 'class-validator';
import { Transform } from 'class-transformer';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { PERMISSIONS } from '../../permission/permission.list';

// A querystring with exactly one `inOrganizationIds=x` parses to a bare
// string, not a single-element array - normalize both so `@IsArray()`
// accepts it.
const toArray = ({ value }: { value: unknown }): unknown =>
  value === undefined || Array.isArray(value) ? value : [value];

export class GrantReadMeQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description:
      "Only include grants in these organizations, including grants on the organizations' teams",
    type: [String],
    example: ['123e4567-e89b-12d3-a456-426614174000'],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  public inOrganizationIds?: string[];

  @ApiPropertyOptional({
    description:
      "Exclude grants in these organizations, including grants on the organizations' teams",
    type: [String],
    example: ['123e4567-e89b-12d3-a456-426614174000'],
  })
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  public ninOrganizationIds?: string[];
}

// One organization or one team; the service refuses neither or both
export class GrantPlaceQueryDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsUUID()
  public organizationId?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsUUID()
  public teamId?: string;
}

export class GrantUpdateManyBodyDTO extends GrantPlaceQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiProperty({ type: String })
  @IsUUID()
  public userId: string;

  @ApiProperty({
    type: [String],
    description:
      'Every permission the user should hold in this place; the rest are removed',
    example: ['userIntegration.readMany', 'search.results'],
  })
  @IsArray()
  @IsIn(PERMISSIONS, { each: true })
  public permissions: string[];
}
