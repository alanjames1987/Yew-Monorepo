import { ApiProperty } from '@nestjs/swagger';

import {
  BaseReadOneResponseDTO,
  BaseUpdateOneResponseDTO,
} from '../../../common/dto/responses';

export class UserSettingResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public userId: string;

  @ApiProperty({ type: String, nullable: true })
  public defaultSearchEmbeddingConfigId: string | null;

  @ApiProperty({ type: String, nullable: true })
  public defaultRagConfigId: string | null;

  @ApiProperty({ type: String, nullable: true })
  public defaultAgentConfigId: string | null;

  @ApiProperty({ type: String, nullable: true })
  public defaultRerankConfigId: string | null;

  @ApiProperty({ type: String, nullable: true })
  public defaultCitationConfigId: string | null;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

export class UserSettingReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'userSetting.read';
  }

  @ApiProperty({ type: UserSettingResult })
  public result: UserSettingResult;
}

export class UserSettingUpdateOneResponseDTO extends BaseUpdateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'userSetting.updateOne';
  }

  @ApiProperty({ type: UserSettingResult })
  public result: UserSettingResult;
}
