import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsEmail,
  IsOptional,
  IsUUID,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

// First run: the account comes before any organization
export class UserCreateBootstrapBodyDTO {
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

// An admin's new account joins the organization and team they choose, like an
// invitation
export class UserCreateOneBodyDTO extends UserCreateBootstrapBodyDTO {
  @ApiProperty({ type: String })
  @IsUUID()
  public organizationId: string;

  @ApiProperty({ type: String })
  @IsUUID()
  public teamId: string;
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
