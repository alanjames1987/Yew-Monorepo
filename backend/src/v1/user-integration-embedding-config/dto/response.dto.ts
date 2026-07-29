import { ApiProperty } from '@nestjs/swagger';

import {
  BaseCreateOneResponseDTO,
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
  BaseUpdateOneResponseDTO,
} from '../../../common/dto/responses';

export class UserIntegrationEmbeddingConfigResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public userId: string;

  @ApiProperty({ type: String })
  public userIntegrationId: string;

  @ApiProperty({ type: String })
  public embeddingConfigId: string;

  @ApiProperty({ type: Number, nullable: true })
  public chunkSize: number | null;

  @ApiProperty({ type: Number, nullable: true })
  public chunkOverlap: number | null;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

export class UserIntegrationEmbeddingConfigCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  @ApiProperty({ type: UserIntegrationEmbeddingConfigResult })
  public result: UserIntegrationEmbeddingConfigResult;
}

export class UserIntegrationEmbeddingConfigReadOneResponseDTO extends BaseReadOneResponseDTO {
  @ApiProperty({ type: UserIntegrationEmbeddingConfigResult })
  public result: UserIntegrationEmbeddingConfigResult;
}

export class UserIntegrationEmbeddingConfigReadManyResponseDTO extends BaseReadManyResponseDTO {
  @ApiProperty({ type: [UserIntegrationEmbeddingConfigResult] })
  public results: UserIntegrationEmbeddingConfigResult[];
}

export class UserIntegrationEmbeddingConfigUpdateOneResponseDTO extends BaseUpdateOneResponseDTO {
  @ApiProperty({ type: UserIntegrationEmbeddingConfigResult })
  public result: UserIntegrationEmbeddingConfigResult;
}
