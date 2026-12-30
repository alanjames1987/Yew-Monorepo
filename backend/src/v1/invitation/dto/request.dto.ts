import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

export class InvitationCreateOneBodyDTO {
  @ApiProperty({ type: String, example: 'someone@example.com' })
  @IsEmail()
  @Transform((prop) => prop.value.trim().toLowerCase())
  public email: string;

  @ApiProperty({ type: String })
  @IsUUID()
  public teamId: string;
}

export class InvitationReadManyQueryDTO extends BaseReadManyQueryDTO {}

// Signing up from the link: the email is the invitation's
export class InvitationSignUpOneBodyDTO {
  @ApiPropertyOptional({ type: String, example: 'Jane Doe' })
  @IsOptional()
  @IsString()
  public name?: string;

  @ApiProperty({ type: String, description: 'At least 8 characters' })
  @IsString()
  @MinLength(8)
  public password: string;

  @ApiPropertyOptional({
    type: String,
    description: "The new account's own organization. Defaults to 'Personal'.",
    example: 'Personal',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  public organizationName?: string;
}
