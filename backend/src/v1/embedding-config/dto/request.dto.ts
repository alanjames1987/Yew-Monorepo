import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsObject, IsUUID } from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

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
    example: 'openai',
  })
  @IsString()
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
}

export class EmbeddingConfigReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }
}

export class UserIntegrationEmbeddingConfigAttachBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    type: String,
    description: 'Embedding config id to attach to this user integration',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsUUID()
  public embeddingConfigId: string;
}
