import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

export class OauthConsentReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }
}
