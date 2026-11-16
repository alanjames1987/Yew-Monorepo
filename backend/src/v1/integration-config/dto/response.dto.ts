import { ApiProperty } from '@nestjs/swagger';

import {
  BaseCreateOneResponseDTO,
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
  BaseUpdateOneResponseDTO,
} from '../../../common/dto/responses';

// credentials deliberately excluded - never returned over the API. `configured`
// is what lets the UI show a "configured" state without exposing secrets.
export class IntegrationConfigResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public userId: string;

  @ApiProperty({ type: String, example: 'gmail' })
  public integrationDomain: string;

  @ApiProperty({
    type: Boolean,
    description: 'Whether any credential values are stored for this config.',
  })
  public configured: boolean;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

export class IntegrationConfigCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'integrationConfig.createOne';
  }

  @ApiProperty({ type: IntegrationConfigResult })
  public result: IntegrationConfigResult;
}

export class IntegrationConfigReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'integrationConfig.readOne';
  }

  @ApiProperty({ type: IntegrationConfigResult })
  public result: IntegrationConfigResult;
}

export class IntegrationConfigReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'integrationConfig.readMany';
  }

  @ApiProperty({ type: [IntegrationConfigResult] })
  public results: IntegrationConfigResult[];
}

export class IntegrationConfigUpdateOneResponseDTO extends BaseUpdateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'integrationConfig.updateOne';
  }

  @ApiProperty({ type: IntegrationConfigResult })
  public result: IntegrationConfigResult;
}
