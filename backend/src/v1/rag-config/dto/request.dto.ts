import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength, IsUUID } from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { CHAT_MODEL_PROVIDERS } from '../../../common/llm/build-chat-model';

// The flat columns (model/baseUrl/apiKey) are passed through to
// buildChatModel() via the service.
export class RagConfigCreateOneBodyDTO {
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
      'Provider routing key. openai also covers OpenAI-compatible servers via baseUrl.',
    enum: CHAT_MODEL_PROVIDERS,
    example: 'anthropic',
  })
  @IsString()
  @IsIn(CHAT_MODEL_PROVIDERS)
  public provider: string;

  @ApiProperty({
    type: String,
    required: false,
    description:
      'Secret API key the provider adapter needs. Write-only - never returned in responses. Optional for self-hosted providers like Ollama.',
    example: 'sk-...',
  })
  @IsOptional()
  @IsString()
  public apiKey?: string;

  @ApiProperty({
    type: String,
    description: 'The model the adapter runs.',
    example: 'claude-sonnet-5-5',
  })
  @IsString()
  public model: string;

  @ApiProperty({
    type: String,
    required: false,
    description:
      'Optional base URL for self-hosted or OpenAI-compatible servers.',
    example: 'http://localhost:11434',
  })
  @IsOptional()
  @IsString()
  public baseUrl?: string;

  @ApiProperty({
    type: String,
    required: false,
    description: 'User-supplied display label. Falls back to model if unset.',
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

// Every field is optional. Any change to provider/apiKey/model/baseUrl is
// re-validated. Send null for name or prompt to clear it.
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

  @ApiProperty({
    type: String,
    required: false,
    description: 'Secret API key. Write-only - never returned in responses.',
    example: 'sk-...',
  })
  @IsOptional()
  @IsString()
  public apiKey?: string;

  @ApiProperty({ type: String, required: false, example: 'gpt-5' })
  @IsOptional()
  @IsString()
  public model?: string;

  @ApiProperty({ type: String, required: false })
  @IsOptional()
  @IsString()
  public baseUrl?: string;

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
