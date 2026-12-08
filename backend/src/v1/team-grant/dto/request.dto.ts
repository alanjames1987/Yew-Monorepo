import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsIn, IsUUID } from 'class-validator';

import { PERMISSIONS } from '../../permission/permission.list';

export class TeamGrantReadManyQueryDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({ type: String })
  @IsUUID()
  public teamId: string;
}

export class TeamGrantUpdateManyBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({ type: String })
  @IsUUID()
  public teamId: string;

  @ApiProperty({
    type: [String],
    description: 'Every permission the team should hold; the rest are removed',
    example: ['userIntegration.readMany', 'search.results'],
  })
  @IsArray()
  @IsIn(PERMISSIONS, { each: true })
  public permissions: string[];
}
