import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { IsString, IsEmail, IsOptional } from 'class-validator';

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
  email: string;

  @ApiProperty({
    type: String,
    example: 'password',
  })
  @IsString()
  password: string;
}

export class UserCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  operation: string = 'createOne.user';
}
