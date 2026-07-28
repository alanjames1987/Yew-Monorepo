import { ApiProperty } from '@nestjs/swagger';

import {
  BaseCreateOneResponseDTO,
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
} from '../../../common/dto/responses';

// credentials deliberately excluded - same redaction principle as
// UserIntegrationEntity.toJSON(), never returned over the API.
export class EmbeddingConfigResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public userId: string;

  @ApiProperty({ type: String, example: 'openai' })
  public provider: string;

  @ApiProperty({ type: Object })
  public config: Record<string, any>;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Auto-discovered from the validation call, not user-supplied',
  })
  public dimension: number | null;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

export class EmbeddingConfigCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  @ApiProperty({ type: EmbeddingConfigResult })
  public result: EmbeddingConfigResult;
}

export class EmbeddingConfigReadOneResponseDTO extends BaseReadOneResponseDTO {
  @ApiProperty({ type: EmbeddingConfigResult })
  public result: EmbeddingConfigResult;
}

export class EmbeddingConfigReadManyResponseDTO extends BaseReadManyResponseDTO {
  @ApiProperty({ type: [EmbeddingConfigResult] })
  public results: EmbeddingConfigResult[];
}

export class UserIntegrationEmbeddingConfigResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public userIntegrationId: string;

  @ApiProperty({ type: String })
  public embeddingConfigId: string;

  @ApiProperty({ type: Date })
  public createdAt: Date;
}

export class UserIntegrationEmbeddingConfigCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  @ApiProperty({ type: UserIntegrationEmbeddingConfigResult })
  public result: UserIntegrationEmbeddingConfigResult;
}

export class UserIntegrationEmbeddingConfigReadManyResponseDTO extends BaseReadManyResponseDTO {
  @ApiProperty({ type: [UserIntegrationEmbeddingConfigResult] })
  public results: UserIntegrationEmbeddingConfigResult[];
}
