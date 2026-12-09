import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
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
  public organizationId: string;

  @ApiProperty({ type: String })
  @IsUUID()
  public teamId: string;
}

export class InvitationReadManyQueryDTO extends BaseReadManyQueryDTO {
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsUUID()
  public organizationId?: string;
}

export class InvitationAcceptOneBodyDTO {
  @ApiPropertyOptional({ type: String, example: 'Jane Doe' })
  @IsOptional()
  @IsString()
  public name?: string;

  @ApiProperty({ type: String, description: 'At least 8 characters' })
  @IsString()
  @MinLength(8)
  public password: string;
}
