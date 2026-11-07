import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

export class OauthRefreshTokenReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }
}
