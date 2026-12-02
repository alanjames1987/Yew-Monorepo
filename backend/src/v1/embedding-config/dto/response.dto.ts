import { ApiProperty } from '@nestjs/swagger';

import {
  BaseCreateOneResponseDTO,
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
  BaseUpdateOneResponseDTO,
} from '../../../common/dto/responses';

// apiKey deliberately excluded - same redaction principle as
// UserIntegrationEntity.toJSON(), never returned over the API.
export class EmbeddingConfigResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({
    type: String,
    description: 'The organization that owns it',
  })
  public organizationId: string;

  @ApiProperty({ type: String, description: 'Who created it' })
  public createdByUserId: string;

  @ApiProperty({ type: String, example: 'openai' })
  public provider: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'User-supplied display label, falls back to model when unset',
  })
  public name: string | null;

  @ApiProperty({ type: String, example: 'text-embedding-3-small' })
  public model: string;

  @ApiProperty({ type: String, nullable: true })
  public baseUrl: string | null;

  @ApiProperty({ type: Number, nullable: true })
  public chunkSize: number | null;

  @ApiProperty({ type: Number, nullable: true })
  public chunkOverlap: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Auto-discovered from the validation call, not user-supplied',
  })
  public dimension: number | null;

  @ApiProperty({
    type: Boolean,
    description:
      'Attached automatically to every integration added from now on',
  })
  public alwaysApply: boolean;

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

export class EmbeddingConfigUpdateOneResponseDTO extends BaseUpdateOneResponseDTO {
  @ApiProperty({ type: EmbeddingConfigResult })
  public result: EmbeddingConfigResult;
}
