import { ApiProperty } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  IsUUID,
} from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { Trim } from '../../../common/dto/transforms';
import {
  RERANK_PROVIDERS,
  RERANK_MAX_CANDIDATE_LIMIT,
} from '../../../common/llm/build-reranker';

// The flat columns (model/baseUrl/apiKey) are passed through to rerank()
// via the service.
export class RerankConfigCreateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    type: String,
    description: 'The organization the config belongs to',
  })
  @IsUUID()
  public organizationId: string;

  @ApiProperty({
    type: String,
    description:
      'Provider routing key. infinity is the self-hosted cross-encoder server; cohere/jina/voyage are hosted rerank APIs.',
    enum: RERANK_PROVIDERS,
    example: 'infinity',
  })
  @Trim()
  @IsString()
  @IsIn(RERANK_PROVIDERS)
  public provider: string;

  @ApiProperty({
    type: String,
    required: false,
    description:
      'Secret API key the hosted provider needs. Write-only - never returned in responses. Not needed for a self-hosted Infinity.',
    example: 'sk-...',
  })
  @IsOptional()
  @Trim()
  @IsString()
  public apiKey?: string;

  @ApiProperty({
    type: String,
    description: 'The reranker model to run.',
    example: 'BAAI/bge-reranker-v2-m3',
  })
  @Trim()
  @IsString()
  public model: string;

  @ApiProperty({
    type: String,
    required: false,
    description:
      'Base URL for the rerank endpoint. Required for the self-hosted infinity provider; hosted providers fall back to their default endpoint when unset.',
    example: 'http://localhost:7997',
  })
  @IsOptional()
  @Trim()
  @IsString()
  public baseUrl?: string;

  @ApiProperty({
    type: String,
    required: false,
    description: 'User-supplied display label. Falls back to model if unset.',
    example: 'bge-reranker (homelab)',
  })
  @IsOptional()
  @Trim()
  @IsString()
  public name?: string;

  @ApiProperty({
    type: Number,
    required: false,
    description:
      'How many top results the reranker should return. Leave unset to let the caller decide at rerank time.',
    minimum: 1,
    maximum: 1000,
    example: 20,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  public topN?: number;

  @ApiProperty({
    type: Number,
    required: false,
    description:
      'Candidate window: how many top fused search results get fed into the reranker. Admin tuning knob - higher is more thorough but slower. Defaults to 200.',
    minimum: 1,
    maximum: RERANK_MAX_CANDIDATE_LIMIT,
    example: 200,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(RERANK_MAX_CANDIDATE_LIMIT)
  public candidateLimit?: number;
}

// Every field is optional. Any change to provider/apiKey/model/baseUrl is
// re-validated. Send null for name or topN to clear it.
export class RerankConfigUpdateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    type: String,
    required: false,
    enum: RERANK_PROVIDERS,
    example: 'cohere',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @IsIn(RERANK_PROVIDERS)
  public provider?: string;

  @ApiProperty({
    type: String,
    required: false,
    description: 'Secret API key. Write-only - never returned in responses.',
    example: 'sk-...',
  })
  @IsOptional()
  @Trim()
  @IsString()
  public apiKey?: string;

  @ApiProperty({ type: String, required: false, example: 'rerank-v3.5' })
  @IsOptional()
  @Trim()
  @IsString()
  public model?: string;

  @ApiProperty({ type: String, required: false })
  @IsOptional()
  @Trim()
  @IsString()
  public baseUrl?: string;

  @ApiProperty({ type: String, required: false, nullable: true })
  @IsOptional()
  @Trim()
  @IsString()
  public name?: string | null;

  @ApiProperty({
    type: Number,
    required: false,
    nullable: true,
    minimum: 1,
    maximum: 1000,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  public topN?: number | null;

  @ApiProperty({
    type: Number,
    required: false,
    minimum: 1,
    maximum: RERANK_MAX_CANDIDATE_LIMIT,
    example: 200,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(RERANK_MAX_CANDIDATE_LIMIT)
  public candidateLimit?: number;
}

export class RerankConfigReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }
}
