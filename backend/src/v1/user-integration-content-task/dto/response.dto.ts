import { ApiProperty } from '@nestjs/swagger';

import {
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
} from '../../../common/dto/responses';

export class UserIntegrationContentTaskResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public userId: string;

  @ApiProperty({ type: String, nullable: true })
  public userIntegrationId: string | null;

  @ApiProperty({ type: String })
  public integrationDomain: string;

  @ApiProperty({ type: String })
  public taskType: string;

  @ApiProperty({
    type: String,
    enum: ['queued', 'active', 'completed', 'failed', 'stalled'],
  })
  public status: string;

  @ApiProperty({
    type: Object,
    description:
      'Redacted task payload (credentials/config/syncState removed).',
  })
  public payload: Record<string, any>;

  @ApiProperty({ type: Number, nullable: true })
  public outputCount: number | null;

  @ApiProperty({ type: Number, nullable: true })
  public followUpTaskCount: number | null;

  @ApiProperty({ type: Number, nullable: true })
  public attemptsMade: number | null;

  @ApiProperty({ type: String, nullable: true })
  public error: string | null;

  @ApiProperty({ type: Date, nullable: true })
  public queuedAt: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  public startedAt: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  public finishedAt: Date | null;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

export class UserIntegrationContentTaskReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'userIntegrationContentTask.readOne';
  }

  @ApiProperty({ type: UserIntegrationContentTaskResult })
  public result: UserIntegrationContentTaskResult;
}

export class UserIntegrationContentTaskReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'userIntegrationContentTask.readMany';
  }

  @ApiProperty({ type: [UserIntegrationContentTaskResult] })
  public results: UserIntegrationContentTaskResult[];
}
