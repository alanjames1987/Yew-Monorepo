import { ApiProperty } from '@nestjs/swagger';

import { IsString, IsEmail } from 'class-validator';

// system libs

import { BaseCreateOneResponseDTO } from '../../../dto/responses';

export class SessionCreateOneBodyDTO {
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

export class SessionCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  operation: string = 'createOne.session';
}
