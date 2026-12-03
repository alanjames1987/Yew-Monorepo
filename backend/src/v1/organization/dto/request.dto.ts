import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { Trim } from '../../../common/dto/transforms';

export class OrganizationCreateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({ type: String, example: 'Main', maxLength: 255 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  public name: string;
}

export class OrganizationUpdateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({ type: String, example: 'Main', maxLength: 255 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  public name: string;
}

export class OrganizationReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }
}

export class OrganizationTransferOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    type: String,
    description: 'The new owner, who must already be a member',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsUUID('4')
  public ownerUserId: string;
}
