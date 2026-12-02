import { ApiProperty } from '@nestjs/swagger';

import {
  BaseCreateOneResponseDTO,
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
  BaseUpdateOneResponseDTO,
} from '../../../common/dto/responses';

// apiKey deliberately excluded - never returned over the API.
export class RagConfigResult {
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

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

export class RagConfigCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'ragConfig.createOne';
  }

  @ApiProperty({ type: RagConfigResult })
  public result: RagConfigResult;
}

export class RagConfigReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'ragConfig.readOne';
  }

  @ApiProperty({ type: RagConfigResult })
  public result: RagConfigResult;
}

export class RagConfigReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'ragConfig.readMany';
  }

  @ApiProperty({ type: [RagConfigResult] })
  public results: RagConfigResult[];
}

export class RagConfigUpdateOneResponseDTO extends BaseUpdateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'ragConfig.updateOne';
  }

  @ApiProperty({ type: RagConfigResult })
  public result: RagConfigResult;
}
