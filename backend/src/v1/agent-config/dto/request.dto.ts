import { ApiProperty } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { CHAT_MODEL_PROVIDERS } from '../../../common/llm/build-chat-model';

// Bounds for maxSteps. The upper bound is a sanity limit, not a
// recommendation - the entity defaults to 10.
export const AGENT_CONFIG_MAX_STEPS_MIN = 1;
export const AGENT_CONFIG_MAX_STEPS_MAX = 100;

// Same near-raw JSON approach as EmbeddingConfigCreateOneBodyDTO:
// credentials/config are passed through to buildChatModel() as-is.
export class AgentConfigCreateOneBodyDTO {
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
    example: 'Sonnet (agent)',
  })
  @IsOptional()
  @IsString()
  public name?: string;

  @ApiProperty({
    type: String,
    required: false,
    description:
      "A personality added to the model's built-in behavior when it runs. Plain text, no placeholders.",
    example: 'Work carefully and explain each step you take.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  public prompt?: string;

  @ApiProperty({
    type: Number,
    required: false,
    default: 10,
    minimum: AGENT_CONFIG_MAX_STEPS_MIN,
    maximum: AGENT_CONFIG_MAX_STEPS_MAX,
    description:
      'The most steps (model calls / tool rounds) one agent run may take before it is stopped',
    example: 10,
  })
  @IsOptional()
  @IsInt()
  @Min(AGENT_CONFIG_MAX_STEPS_MIN)
  @Max(AGENT_CONFIG_MAX_STEPS_MAX)
  public maxSteps?: number;
}

// Every field is optional. credentials/config replace the stored object
// as a whole when sent (same as UserIntegration's config), and any change
// to provider/credentials/config is re-validated. Send null for name or
// prompt to clear it. maxSteps can't be cleared, only changed.
export class AgentConfigUpdateOneBodyDTO {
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

  @ApiProperty({
    type: Number,
    required: false,
    minimum: AGENT_CONFIG_MAX_STEPS_MIN,
    maximum: AGENT_CONFIG_MAX_STEPS_MAX,
  })
  @IsOptional()
  @IsInt()
  @Min(AGENT_CONFIG_MAX_STEPS_MIN)
  @Max(AGENT_CONFIG_MAX_STEPS_MAX)
  public maxSteps?: number;
}

export class AgentConfigReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }
}
