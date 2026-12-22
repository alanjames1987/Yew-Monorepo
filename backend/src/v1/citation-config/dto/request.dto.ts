import { ApiProperty } from '@nestjs/swagger';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  IsUUID,
} from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { Trim } from '../../../common/dto/transforms';
import { RERANK_PROVIDERS } from '../../../common/llm/build-reranker';

// The flat columns (model/baseUrl/apiKey) are passed through to the
// cross-encoder call via the service.
export class CitationConfigCreateOneBodyDTO {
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
    description: 'The cross-encoder model to run.',
    example: 'BAAI/bge-reranker-v2-m3',
  })
  @Trim()
  @IsString()
  public model: string;

  @ApiProperty({
    type: String,
    required: false,
    description:
      'Base URL for the cross-encoder endpoint. Required for the self-hosted infinity provider; hosted providers fall back to their default endpoint when unset.',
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
      'Absolute support-score cutoff (0..1). A source is kept as a citation only if its cross-encoder score against the generated summary is >= this value. Defaults to 0.5.',
    minimum: 0,
    maximum: 1,
    example: 0.5,
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  public minConfidence?: number;
}

// Every field is optional. Any change to provider/apiKey/model/baseUrl is
// re-validated. Send null for name to clear it.
export class CitationConfigUpdateOneBodyDTO {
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
    description:
      'Absolute support-score cutoff (0..1). A source is kept as a citation only if its cross-encoder score against the generated summary is >= this value.',
    minimum: 0,
    maximum: 1,
    example: 0.5,
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  public minConfidence?: number;
}

export class CitationConfigReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }
}
