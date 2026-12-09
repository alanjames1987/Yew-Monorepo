import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

export class OauthConsentReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  // Only this person's: the account pages pass the signed-in user, since an
  // admin's grants also reach other people's
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsUUID()
  public userId?: string;
}
