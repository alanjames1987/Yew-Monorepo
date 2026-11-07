import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

export class OauthClientReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({
    description: 'Filter by client name (exact match).',
    type: String,
  })
  @IsOptional()
  @IsString()
  public clientName?: string;
}
