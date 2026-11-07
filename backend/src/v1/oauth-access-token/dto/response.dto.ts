import { ApiProperty } from '@nestjs/swagger';

import {
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
} from '../../../common/dto/responses';

// The token value itself is never returned here - this is a management
// listing, not the token issuance response (that's the raw OAuth token
// endpoint, a different, unwrapped response shape entirely).
export class OauthAccessTokenResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public oauthClientId: string;

  @ApiProperty({ type: String })
  public userId: string;

  @ApiProperty({ type: String })
  public oauthConsentId: string;

  @ApiProperty({ type: Date })
  public expiresAt: Date;

  @ApiProperty({ type: Date })
  public createdAt: Date;
}

export class OauthAccessTokenReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'oauthAccessToken.readMany';
  }

  @ApiProperty({ type: [OauthAccessTokenResult] })
  public results: OauthAccessTokenResult[];
}

export class OauthAccessTokenReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'oauthAccessToken.readOne';
  }

  @ApiProperty({ type: OauthAccessTokenResult })
  public result: OauthAccessTokenResult;
}
