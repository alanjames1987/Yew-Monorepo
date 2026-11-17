import { ApiProperty } from '@nestjs/swagger';

import {
  BaseCreateOneResponseDTO,
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
  BaseUpdateOneResponseDTO,
} from '../../../common/dto/responses';

// The full raw key is NEVER included here - only the masked form. The raw key
// is returned exactly once, by the create endpoint, via ApiKeyCreateResult.
export class ApiKeyResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public userId: string;

  @ApiProperty({ type: String, nullable: true })
  public name: string | null;

  @ApiProperty({
    type: String,
    example: '########-####-####-####-fa68b1952fbe',
    description:
      'Masked key - only the last segment is ever shown after creation.',
  })
  public maskedKey: string;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

// Create ONLY: includes the full raw key, shown to the user this one time and
// never retrievable again.
export class ApiKeyCreateResult extends ApiKeyResult {
  @ApiProperty({
    type: String,
    description:
      'The full API key. Shown ONCE at creation and never retrievable again.',
  })
  public key: string;
}

export class ApiKeyCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'apiKey.createOne';
  }

  @ApiProperty({ type: ApiKeyCreateResult })
  public result: ApiKeyCreateResult;
}

export class ApiKeyReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'apiKey.readOne';
  }

  @ApiProperty({ type: ApiKeyResult })
  public result: ApiKeyResult;
}

export class ApiKeyReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'apiKey.readMany';
  }

  @ApiProperty({ type: [ApiKeyResult] })
  public results: ApiKeyResult[];
}

export class ApiKeyUpdateOneResponseDTO extends BaseUpdateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'apiKey.updateOne';
  }

  @ApiProperty({ type: ApiKeyResult })
  public result: ApiKeyResult;
}
