import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsString,
  IsInt,
  IsOptional,
  IsUUID,
} from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { EMBEDDING_PROVIDERS } from '../providers/build-embeddings';

export class EmbeddingConfigCreateOneBodyDTO {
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
      'Provider routing key, e.g. openai, ollama, voyage, google-genai, mistralai',
    enum: EMBEDDING_PROVIDERS,
    example: 'openai',
  })
  @IsString()
  @IsIn(EMBEDDING_PROVIDERS)
  public provider: string;

  @ApiProperty({
    type: String,
    description: 'Model the provider adapter embeds with',
    example: 'text-embedding-3-small',
  })
  @IsString()
  public model: string;

  @ApiProperty({
    type: String,
    required: false,
    description:
      'Endpoint override, required for Ollama/self-hosted OpenAI-compatible servers',
    example: 'http://localhost:11434',
  })
  @IsOptional()
  @IsString()
  public baseUrl?: string;

  @ApiProperty({
    type: Number,
    required: false,
    description: 'Chunk size in characters',
    example: 2000,
  })
  @IsOptional()
  @IsInt()
  public chunkSize?: number;

  @ApiProperty({
    type: Number,
    required: false,
    description: 'Chunk overlap in characters',
    example: 200,
  })
  @IsOptional()
  @IsInt()
  public chunkOverlap?: number;

  @ApiProperty({
    type: String,
    required: false,
    description: 'Secret material the provider adapter needs (API key)',
    example: 'sk-...',
  })
  @IsOptional()
  @IsString()
  public apiKey?: string;

  @ApiProperty({
    type: String,
    required: false,
    description:
      'User-supplied display label, so multiple configs are distinguishable in a dropdown. Falls back to config.model if unset.',
    example: 'qwen3-embedding:8b (production)',
  })
  @IsOptional()
  @IsString()
  public name?: string;

  @ApiProperty({
    type: Boolean,
    required: false,
    description:
      'Attach this config automatically to every integration added from now on. Existing integrations are not changed.',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  public alwaysApply?: boolean;
}

export class EmbeddingConfigUpdateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    type: String,
    required: false,
    description: 'User-supplied display label',
    example: 'qwen3-embedding:8b (production)',
  })
  @IsOptional()
  @IsString()
  public name?: string;

  @ApiProperty({
    type: Boolean,
    required: false,
    description:
      'Attach this config automatically to every integration added from now on. Existing integrations are not changed.',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  public alwaysApply?: boolean;
}

export class EmbeddingConfigReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }
}
