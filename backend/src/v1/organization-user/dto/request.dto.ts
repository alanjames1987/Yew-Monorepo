import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

export class OrganizationUserReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsUUID()
  public userId?: string;
}
