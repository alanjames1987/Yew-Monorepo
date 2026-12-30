import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsEmail,
  IsOptional,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

// Signing up: an account and the organization it owns (Trello BKWs6MvD)
export class UserSignUpBodyDTO {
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

  @ApiProperty({
    type: String,
    description: 'Name of the organization the new account owns',
    example: 'Doe Family',
  })
  @IsString()
  @Transform((prop) =>
    typeof prop.value === 'string' ? prop.value.trim() : prop.value,
  )
  @MinLength(1)
  @MaxLength(255)
  public organizationName: string;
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
