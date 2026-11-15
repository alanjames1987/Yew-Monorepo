import { ApiProperty } from '@nestjs/swagger';

import { BaseReadManyQueryDTO } from '../../../common/dto/requests';
import { BaseReadManyResponseDTO } from '../../../common/dto/responses';

// Pagination/sort only - inherited from the base. The list is always scoped
// to the caller's own queries in the service.
export class SearchQueryReadManyQueryDTO extends BaseReadManyQueryDTO {
  constructor(value: any) {
    super(value);
    Object.assign(this, value);
  }
}

export class SearchQueryResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({
    type: Object,
    description:
      'The recorded query parameters (q plus any filters) as they were submitted.',
  })
  public query: Record<string, any>;

  @ApiProperty({ type: Date })
  public createdAt: Date;
}

export class SearchQueryReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'searchQuery.readMany';
  }

  @ApiProperty({ type: [SearchQueryResult] })
  public results: SearchQueryResult[];
}
