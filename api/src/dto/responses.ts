import { ApiProperty } from '@nestjs/swagger';

import { Schema, Types } from 'mongoose';

import { uuidv7 } from 'uuidv7';

export class BaseResult {
  @ApiProperty({
    type: Schema.Types.ObjectId,
    example: new Types.ObjectId(),
  })
  private _id: string;

  @ApiProperty({
    type: Date,
  })
  private createdAt: Date;

  @ApiProperty({
    type: Date,
  })
  private updatedAt: Date;
}

// baseOne

export class BaseOneResponseDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    type: String,
    example: uuidv7(),
  })
  private requestId: string = uuidv7();

  @ApiProperty({
    type: Date,
  })
  private timestamp: Date = new Date();

  @ApiProperty({
    type: String,
    example: 'action.resource',
  })
  public operation: string = '';

  @ApiProperty({
    type: BaseResult,
  })
  public result: BaseResult | any = {};
}

// baseMany

export class BaseManyResponsePagination {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    type: Number,
  })
  public current: number = 1;

  @ApiProperty({
    type: Number,
  })
  public total: number = 0;

  @ApiProperty({
    type: Number,
    example: 1000,
  })
  items: number;
}

export class BaseManyResponseDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({
    type: String,
  })
  private requestId: string = uuidv7();

  @ApiProperty({
    type: Number,
  })
  private timestamp: Date = new Date();

  @ApiProperty({
    type: String,
  })
  public operation: string = '';

  @ApiProperty({
    type: Object,
  })
  public query: any = {};

  @ApiProperty({
    type: BaseManyResponsePagination,
  })
  public pagination: BaseManyResponsePagination;

  @ApiProperty({
    type: [BaseResult],
  })
  public results: BaseResult[] | any[] = [];
}

// createOne

export class BaseCreateOneResponseDTO extends BaseOneResponseDTO {
  constructor(value: any) {
    super(value);

    if (value.result) {
      this.result = value.result;
    }
  }
}

// readMany

export class BaseReadManyResponseDTO extends BaseManyResponseDTO {
  constructor(value: any) {
    super(value);

    if (value.query) {
      this.query = value.query;
    }

    if (value.results) {
      this.results = value.results;
    }
  }
}

// readOne

export class BaseReadOneResponseDTO extends BaseOneResponseDTO {
  constructor(value: any) {
    super(value);

    if (value.result) {
      this.result = value.result;
    }
  }
}

// updateOne

export class BaseUpdateOneResponseDTO extends BaseOneResponseDTO {
  constructor(value: any) {
    super(value);

    if (value.result) {
      this.result = value.result;
    }
  }
}
