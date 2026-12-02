import { ApiProperty } from '@nestjs/swagger';

import {
  BaseCreateOneResponseDTO,
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
  BaseUpdateOneResponseDTO,
} from '../../../common/dto/responses';

// apiKey deliberately excluded - never returned over the API.
export class RerankConfigResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({
    type: String,
    description: 'The organization that owns it',
  })
  public organizationId: string;

  @ApiProperty({ type: String, description: 'Who created it' })
  public createdByUserId: string;

  @ApiProperty({ type: String, example: 'infinity' })
  public provider: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'User-supplied display label, falls back to model when unset',
  })
  public name: string | null;

  @ApiProperty({ type: String, example: 'BAAI/bge-reranker-v2-m3' })
  public model: string;

  @ApiProperty({ type: String, nullable: true })
  public baseUrl: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'How many top results the reranker returns, or null',
  })
  public topN: number | null;

  @ApiProperty({
    type: Number,
    description:
      'Candidate window: how many top fused search results are fed into the reranker',
    example: 200,
  })
  public candidateLimit: number;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

export class RerankConfigCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'rerankConfig.createOne';
  }

  @ApiProperty({ type: RerankConfigResult })
  public result: RerankConfigResult;
}

export class RerankConfigReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'rerankConfig.readOne';
  }

  @ApiProperty({ type: RerankConfigResult })
  public result: RerankConfigResult;
}

export class RerankConfigReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'rerankConfig.readMany';
  }

  @ApiProperty({ type: [RerankConfigResult] })
  public results: RerankConfigResult[];
}

export class RerankConfigUpdateOneResponseDTO extends BaseUpdateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'rerankConfig.updateOne';
  }

  @ApiProperty({ type: RerankConfigResult })
  public result: RerankConfigResult;
}
