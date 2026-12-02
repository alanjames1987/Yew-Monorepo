import { ApiProperty } from '@nestjs/swagger';

import { BaseReadManyResponseDTO } from '../../../common/dto/responses';

export class AgentConfigHistoryResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public agentConfigId: string;

  @ApiProperty({
    type: String,
    description: 'The organization that owns it',
  })
  public organizationId: string;

  @ApiProperty({ type: String, description: 'Who created it' })
  public createdByUserId: string;

  @ApiProperty({
    type: Object,
    description:
      "A full snapshot of the agent_config's public fields as they were when this row was written (no apiKey).",
  })
  public snapshot: Record<string, any>;

  @ApiProperty({ type: Date })
  public createdAt: Date;
}

export class AgentConfigHistoryReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'agentConfigHistory.readMany';
  }

  @ApiProperty({ type: [AgentConfigHistoryResult] })
  public results: AgentConfigHistoryResult[];
}
