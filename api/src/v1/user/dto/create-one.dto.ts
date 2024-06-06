import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { IsString, IsEmail, IsOptional, MinLength } from 'class-validator';

import { Transform } from 'class-transformer';

// system libs

import { BaseCreateOneResponseDTO } from '../../../dto/responses';

export class UserCreateOneBodyDTO {
  @ApiPropertyOptional({
    type: String,
    example: 'Yew',
  })
  @IsOptional()
  @IsString()
  name: string;

  @ApiProperty({
    type: String,
    example: 'test@test.com',
  })
  @IsEmail()
  @Transform((prop) => prop.value.trim().toLowerCase())
  email: string;

  @ApiProperty({
    type: String,
    example: 'password',
  })
  @IsString()
  @MinLength(8)
  password: string;
}

export class UserCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  operation: string = 'createOne.user';

  constructor(value: any) {
    super(value);

    if (value.result) {
      // remove the password from the response
      this.result = JSON.parse(JSON.stringify(value.result));
      delete this.result.password;
    }
  }
}
