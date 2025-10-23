import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsEmail, IsOptional, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

import { BaseReadManyQueryDTO } from '../../../dto/requests';

export class UserReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description: 'Search by email',
    example: 'test@test.com',
  })
  @IsOptional()
  @IsEmail()
  public email?: string;

  @ApiPropertyOptional({
    description: 'Search by name',
    example: 'John Doe',
  })
  @IsOptional()
  @IsString()
  public name?: string;

  public get filter(): any {
    const filter: any = super.filter;

    if (this.email) {
      filter.email = this.email.toLowerCase();
    }

    if (this.name) {
      filter.name = this.name;
    }

    return filter;
  }
}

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
