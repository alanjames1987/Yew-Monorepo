import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
} from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

export class UserSessionCreateOneBodyDTO {
  @ApiProperty({
    description: 'User email address',
    example: 'user@example.com',
  })
  @IsEmail()
  @IsNotEmpty()
  public email: string;

  @ApiProperty({
    description: 'User password',
    example: 'SecurePassword123',
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  public password: string;
}

export class UserSessionReadManyQueryDTO extends BaseReadManyQueryDTO {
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
