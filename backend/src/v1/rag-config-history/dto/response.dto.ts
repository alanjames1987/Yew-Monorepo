import { ApiProperty } from '@nestjs/swagger';

import { BaseReadManyResponseDTO } from '../../../common/dto/responses';

export class RagConfigHistoryResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public ragConfigId: string;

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
      "A full snapshot of the rag_config's fields as they were at this moment. The secret apiKey is excluded - never returned over the API.",
  })
  public snapshot: Record<string, any>;

  @ApiProperty({ type: Date })
  public createdAt: Date;
}

export class RagConfigHistoryReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'ragConfigHistory.readMany';
  }

  @ApiProperty({ type: [RagConfigHistoryResult] })
  public results: RagConfigHistoryResult[];
}
