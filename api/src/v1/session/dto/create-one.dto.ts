import { ApiProperty } from '@nestjs/swagger';

import { IsString, IsEmail } from 'class-validator';

import { Transform } from 'class-transformer';

// system libs

import { BaseCreateOneResponseDTO } from '../../../dto/responses';

export class SessionCreateOneBodyDTO {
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
  password: string;
}

export class SessionCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  operation: string = 'createOne.session';
}
