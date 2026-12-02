import { ApiProperty } from '@nestjs/swagger';

import {
  BaseCreateOneResponseDTO,
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
  BaseUpdateOneResponseDTO,
} from '../../../common/dto/responses';

// apiKey deliberately excluded - never returned over the API.
export class AgentConfigResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({
    type: String,
    description: 'The organization that owns it',
  })
  public organizationId: string;

  @ApiProperty({ type: String, description: 'Who created it' })
  public createdByUserId: string;

  @ApiProperty({ type: String, example: 'anthropic' })
  public provider: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'User-supplied display label, falls back to model when unset',
  })
  public name: string | null;

  @ApiProperty({ type: String, example: 'claude-sonnet-5-5' })
  public model: string;

  @ApiProperty({ type: String, nullable: true })
  public baseUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  public prompt: string | null;

  @ApiProperty({ type: Number, example: 10 })
  public maxSteps: number;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

export class AgentConfigCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'agentConfig.createOne';
  }

  @ApiProperty({ type: AgentConfigResult })
  public result: AgentConfigResult;
}

export class AgentConfigReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'agentConfig.readOne';
  }

  @ApiProperty({ type: AgentConfigResult })
  public result: AgentConfigResult;
}

export class AgentConfigReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'agentConfig.readMany';
  }

  @ApiProperty({ type: [AgentConfigResult] })
  public results: AgentConfigResult[];
}

export class AgentConfigUpdateOneResponseDTO extends BaseUpdateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'agentConfig.updateOne';
  }

  @ApiProperty({ type: AgentConfigResult })
  public result: AgentConfigResult;
}

export class AgentServiceStatusResult {
  @ApiProperty({
    type: Boolean,
    description:
      'The backend has AGENT_SERVICE_URL set (the agent add-on is installed)',
  })
  public configured: boolean;

  @ApiProperty({
    type: Boolean,
    description: "The agent service's health check answered",
  })
  public reachable: boolean;
}

export class AgentConfigServiceStatusResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'agentConfig.readServiceStatus';
  }

  @ApiProperty({ type: AgentServiceStatusResult })
  public result: AgentServiceStatusResult;
}
