import { ApiProperty } from '@nestjs/swagger';

import {
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
} from '../../../common/dto/responses';

// clientId is intentionally the only identifier exposed here - no secret
// exists for a public client, so there's nothing sensitive to redact.
export class OauthClientResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public clientId: string;

  @ApiProperty({ type: String, nullable: true })
  public clientName: string | null;

  @ApiProperty({ type: [String] })
  public redirectUris: string[];

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

export class OauthClientReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'oauthClient.readMany';
  }

  @ApiProperty({ type: [OauthClientResult] })
  public results: OauthClientResult[];
}

export class OauthClientReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'oauthClient.readOne';
  }

  @ApiProperty({ type: OauthClientResult })
  public result: OauthClientResult;
}
