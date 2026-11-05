import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';

import { ApiProperty } from '@nestjs/swagger';

import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { Schema, Types } from 'mongoose';

export class BaseResult {
  @ApiProperty({
    type: Schema.Types.ObjectId,
    example: new Types.ObjectId(),
  })
  private id: string;

  @ApiProperty({
    type: Date,
  })
  private createdAt: Date;

  @ApiProperty({
    type: Date,
  })
  private updatedAt: Date;
}

// base response

export class BaseResponseDTO {
  @ApiProperty({
    type: String,
  })
  private requestId: string;

  @ApiProperty({
    type: Number,
  })
  private duration: number;

  @ApiProperty({
    type: Number,
  })
  private timestamp: Date;

  @ApiProperty({
    type: String,
    example: 'resource.action',
  })
  public operation: string = '';
}

// baseOne

export class BaseOneResponseDTO extends BaseResponseDTO {
  constructor(value: any) {
    super();
    Object.assign(this, value);
  }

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
    description: 'Total count of items matching the query',
    example: 42,
  })
  public total: number;

  // Future pagination fields can be added here:
  // page, pageSize, hasMore, totalPages
}

export class BaseManyResponseDTO extends BaseResponseDTO {
  constructor(value: any) {
    super();
    Object.assign(this, value);
  }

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

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const requestId = request.requestId;
    const start = request.start;

    // TODO: possibly log when APIs responses don't have an operation or other data

    // next.handle().pipe() makes the interceptor run before the response is sent
    return next.handle().pipe(
      map((data) => {
        // A handler that returns a raw string (e.g. /metrics' Prometheus
        // exposition text) must pass through unchanged - spreading a
        // string explodes it into a char-indexed object ({"0":"#",...}),
        // silently corrupting it for any caller expecting plain text.
        if (typeof data === 'string') {
          return data;
        }

        const duration = new Date().getTime() - start.getTime();

        return {
          ...data,
          requestId,
          duration,
          timestamp: new Date(),
        };
      }),
    );
  }
}
