import { ApiProperty } from '@nestjs/swagger';

import { IsString, IsEmail } from 'class-validator';

// system libs

import { BaseCreateOneResponseDTO } from '../../../dto/responses';

export class UserCreateOneBodyDTO {
  @ApiProperty({
    type: String,
  })
  @IsString()
  name: string;

  @ApiProperty({
    type: String,
  })
  @IsEmail()
  email: string;

  @ApiProperty({
    type: String,
  })
  @IsString()
  password: string;
}

export class UserCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  operation: string = 'createOne.user';
}
