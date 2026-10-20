import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, IsObject, IsOptional } from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { EMBEDDING_PROVIDERS } from '../providers/build-embeddings';

// V1 deliberately accepts near-raw JSON for credentials/config (no
// manifest/schema per provider) - see
// plans/advanced-search-vector-embeddings.md "V1 scope decision".
export class EmbeddingConfigCreateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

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
    type: Object,
    description: 'Secret material the provider adapter needs (e.g. apiKey)',
    example: { apiKey: 'sk-...' },
  })
  @IsObject()
  public credentials: Record<string, any>;

  @ApiProperty({
    type: Object,
    description:
      'Everything else the provider adapter needs: model, baseUrl (required for Ollama/self-hosted), chunkSize/chunkOverlap in characters, similarity',
    example: {
      model: 'text-embedding-3-small',
      chunkSize: 2000,
      chunkOverlap: 200,
    },
  })
  @IsObject()
  public config: Record<string, any>;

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
}

export class EmbeddingConfigReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }
}
