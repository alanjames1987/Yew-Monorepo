import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

export class ApiKeyCreateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    type: String,
    required: false,
    description: 'An optional label to identify this key.',
    example: 'CI deploy key',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  public name?: string;
}

// Only the name can be updated - the key itself is immutable.
export class ApiKeyUpdateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    type: String,
    required: false,
    nullable: true,
    description: 'New label for the key. Send null to clear it.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  public name?: string | null;
}

export class ApiKeyReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  // Only this person's: the account pages pass the signed-in user, since an
  // admin's grants also reach other people's
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsUUID()
  public userId?: string;
}
