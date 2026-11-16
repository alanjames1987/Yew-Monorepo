import { ApiProperty } from '@nestjs/swagger';
import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';

export class IntegrationConfigCreateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    type: String,
    description: 'The integration type this config is for (e.g. "gmail").',
    example: 'gmail',
  })
  @IsString()
  @MaxLength(255)
  public integrationDomain: string;

  @ApiProperty({
    type: Object,
    description:
      'The configFlow field values for this integration type (e.g. { clientId, clientSecret }). Write-only - never returned in responses.',
    example: { clientId: '...', clientSecret: '...' },
  })
  @IsObject()
  public credentials: Record<string, any>;
}

// credentials is the only mutable field; send a full replacement bag.
export class IntegrationConfigUpdateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    type: Object,
    required: false,
    description:
      'Replacement configFlow field values. Write-only - never returned in responses.',
    example: { clientId: '...', clientSecret: '...' },
  })
  @IsOptional()
  @IsObject()
  public credentials?: Record<string, any>;
}

export class IntegrationConfigReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }

  @ApiProperty({
    type: String,
    required: false,
    description: 'Filter to a single integration type (e.g. "gmail").',
    example: 'gmail',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  public integrationDomain?: string;
}
