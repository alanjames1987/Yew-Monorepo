import { ApiProperty } from '@nestjs/swagger';

import {
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
} from '../../../common/dto/responses';

export class OauthConsentResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public userId: string;

  @ApiProperty({ type: String })
  public oauthClientId: string;

  @ApiProperty({ type: [String] })
  public scope: string[];

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

export class OauthConsentReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'oauthConsent.readMany';
  }

  @ApiProperty({ type: [OauthConsentResult] })
  public results: OauthConsentResult[];
}

export class OauthConsentReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'oauthConsent.readOne';
  }

  @ApiProperty({ type: OauthConsentResult })
  public result: OauthConsentResult;
}
