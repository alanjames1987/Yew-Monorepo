import { ApiProperty } from '@nestjs/swagger';
import {
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { CHAT_MODEL_PROVIDERS } from '../../../common/llm/build-chat-model';

// Same near-raw JSON approach as EmbeddingConfigCreateOneBodyDTO:
// credentials/config are passed through to buildChatModel() as-is.
export class RagConfigCreateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    type: String,
    description:
      'Provider routing key. openai also covers OpenAI-compatible servers via config.baseUrl.',
    enum: CHAT_MODEL_PROVIDERS,
    example: 'anthropic',
  })
  @IsString()
  @IsIn(CHAT_MODEL_PROVIDERS)
  public provider: string;

  @ApiProperty({
    type: Object,
    required: false,
    description:
      'Secret material the provider adapter needs (e.g. apiKey). Optional for self-hosted providers like Ollama.',
    example: { apiKey: 'sk-...' },
  })
  @IsOptional()
  @IsObject()
  public credentials?: Record<string, any>;

  @ApiProperty({
    type: Object,
    description:
      'model (required) and baseUrl (optional, for self-hosted or OpenAI-compatible servers)',
    example: { model: 'claude-sonnet-5-5' },
  })
  @IsObject()
  public config: Record<string, any>;

  @ApiProperty({
    type: String,
    required: false,
    description:
      'User-supplied display label. Falls back to config.model if unset.',
    example: 'Sonnet (answers)',
  })
  @IsOptional()
  @IsString()
  public name?: string;

  @ApiProperty({
    type: String,
    required: false,
    description:
      "A personality added to the model's built-in behavior when it runs. Plain text, no placeholders.",
    example: 'Answer briefly and cite which document each fact came from.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  public prompt?: string;
}

// Every field is optional. credentials/config replace the stored object
// as a whole when sent (same as UserIntegration's config), and any change
// to provider/credentials/config is re-validated. Send null for name or
// prompt to clear it.
export class RagConfigUpdateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    type: String,
    required: false,
    enum: CHAT_MODEL_PROVIDERS,
    example: 'openai',
  })
  @IsOptional()
  @IsString()
  @IsIn(CHAT_MODEL_PROVIDERS)
  public provider?: string;

  @ApiProperty({ type: Object, required: false, example: { apiKey: 'sk-...' } })
  @IsOptional()
  @IsObject()
  public credentials?: Record<string, any>;

  @ApiProperty({ type: Object, required: false, example: { model: 'gpt-5' } })
  @IsOptional()
  @IsObject()
  public config?: Record<string, any>;

  @ApiProperty({ type: String, required: false, nullable: true })
  @IsOptional()
  @IsString()
  public name?: string | null;

  @ApiProperty({ type: String, required: false, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  public prompt?: string | null;
}

export class RagConfigReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }
}
