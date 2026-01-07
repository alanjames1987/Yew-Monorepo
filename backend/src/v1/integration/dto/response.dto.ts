import { ApiProperty } from '@nestjs/swagger';

import {
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
} from '../../../common/dto/responses';

export class IntegrationResult {
  @ApiProperty({
    type: String,
    example: 'gmail',
    description: 'Unique domain identifier (snake_case)',
  })
  public domain: string;

  @ApiProperty({
    type: String,
    example: 'Gmail',
  })
  public name: string;

  @ApiProperty({
    type: String,
    example: 'Connect your Gmail account to sync emails',
  })
  public description: string;

  @ApiProperty({
    type: String,
    example: '1.0.0',
  })
  public version: string;

  @ApiProperty({
    type: String,
    example: 'Alan James',
  })
  public author?: string;

  @ApiProperty({
    type: String,
    example: '1.0.0',
    description: 'Manifest schema version',
  })
  public manifest: string;

  @ApiProperty({
    type: Object,
    description: 'UI configuration flow definition',
  })
  public controlFlow: any;
}

export class IntegrationReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'integration.readMany';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: [IntegrationResult],
    description: 'List of available integrations',
  })
  public results: IntegrationResult[];
}

export class IntegrationReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'integration.readOne';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: IntegrationResult,
    description: 'Integration details',
  })
  public result: IntegrationResult;
}
