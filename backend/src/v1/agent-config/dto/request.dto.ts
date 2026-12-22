import { ApiProperty } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  IsUUID,
} from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { CHAT_MODEL_PROVIDERS } from '../../../common/llm/build-chat-model';

// Bounds for maxSteps. The upper bound is a sanity limit, not a
// recommendation - the entity defaults to 10.
export const AGENT_CONFIG_MAX_STEPS_MIN = 1;
export const AGENT_CONFIG_MAX_STEPS_MAX = 100;

// The flat columns (model/baseUrl/apiKey) are passed through to
// buildChatModel() via the service.
export class AgentConfigCreateOneBodyDTO {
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

// Every field is optional. Any change to provider/apiKey/model/baseUrl is
// re-validated. Send null for name or prompt to clear it. maxSteps can't
// be cleared, only changed.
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
