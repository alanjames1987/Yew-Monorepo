import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsIn, IsUUID } from 'class-validator';

import { PERMISSIONS } from '../../permission/permission.list';

export class OrganizationGrantReadManyQueryDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({ type: String })
  @IsUUID()
  public organizationId: string;

  @ApiProperty({ type: String })
  @IsUUID()
  public userId: string;
}

export class OrganizationGrantUpdateManyBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({ type: String })
  @IsUUID()
  public organizationId: string;

  @ApiProperty({ type: String })
  @IsUUID()
  public userId: string;

  @ApiProperty({
    type: [String],
    description:
      'Every permission they should be granted; the rest are taken away. Baseline permissions are ignored: every member holds them.',
    example: ['team.createOne', 'userSetting.updateOne.others'],
  })
  @IsArray()
  @IsIn(PERMISSIONS, { each: true })
  public permissions: string[];
}
