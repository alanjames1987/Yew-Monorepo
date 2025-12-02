import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString, MinLength } from 'class-validator';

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

export class UserSessionReadManyQueryDTO extends BaseReadManyQueryDTO {}
