import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { BaseReadManyResponseDTO } from '../../../common/dto/responses';

import { SearchReadManyQueryDTO } from './request.dto';
import { UserIntegrationContentResult } from '../../user-integration-content/dto/response.dto';
import { SearchDebugInfo } from '../search.service';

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

  // Only present when the request had debug=true - see
  // SearchReadManyInput.debug in search.service.ts.
  @ApiPropertyOptional({
    type: Object,
    description:
      'Present only when debug=true was passed. The raw, unfiltered query sent to each engine/vector index, plus a summary of what actually ran and how results were merged',
  })
  public debug?: SearchDebugInfo;
}
