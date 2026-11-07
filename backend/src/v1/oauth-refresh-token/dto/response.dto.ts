import { ApiProperty } from '@nestjs/swagger';

import {
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
} from '../../../common/dto/responses';

export class OauthRefreshTokenResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public oauthClientId: string;

  @ApiProperty({ type: String })
  public userId: string;

  @ApiProperty({ type: String })
  public oauthConsentId: string;

  @ApiProperty({ type: String })
  public accessTokenId: string;

  @ApiProperty({ type: Date })
  public expiresAt: Date;

  @ApiProperty({ type: Date })
  public createdAt: Date;
}

export class OauthRefreshTokenReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'oauthRefreshToken.readMany';
  }

  @ApiProperty({ type: [OauthRefreshTokenResult] })
  public results: OauthRefreshTokenResult[];
}

export class OauthRefreshTokenReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'oauthRefreshToken.readOne';
  }

  @ApiProperty({ type: OauthRefreshTokenResult })
  public result: OauthRefreshTokenResult;
}
