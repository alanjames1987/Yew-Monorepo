import { ApiProperty } from '@nestjs/swagger';

import { BaseReadManyResponseDTO } from '../../../common/dto/responses';

import { SearchReadManyQueryDTO } from './request.dto';
import { UserIntegrationContentResult } from '../../user-integration-content/dto/response.dto';

export class SearchReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'search.readMany';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: SearchReadManyQueryDTO,
    description: 'The query parameters used for this search request',
  })
  public query: SearchReadManyQueryDTO;

  @ApiProperty({
    type: [UserIntegrationContentResult],
    description: 'List of content records matching the search query',
  })
  public results: UserIntegrationContentResult[];
}
