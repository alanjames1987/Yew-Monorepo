import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsEmail, IsOptional, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

export class UserCreateOneBodyDTO {
  @ApiPropertyOptional({
    type: String,
    description: 'User full name',
    example: 'John Doe',
  })
  @IsOptional()
  @IsString()
  public name?: string;

  @ApiProperty({
    type: String,
    description: 'User email address',
    example: 'test@test.com',
  })
  @IsEmail()
  @Transform((prop) => prop.value.trim().toLowerCase())
  public email: string;

  @ApiProperty({
    type: String,
    description: 'User password (minimum 8 characters)',
    example: 'password123',
  })
  @IsString()
  @MinLength(8)
  public password: string;
}

export class UserUpdateOneBodyDTO {
  @ApiPropertyOptional({
    type: String,
    description: 'User full name',
    example: 'John Doe',
  })
  @IsOptional()
  @IsString()
  public name?: string;
}

export class UserReadManyQueryDTO extends BaseReadManyQueryDTO {}
