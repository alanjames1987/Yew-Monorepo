import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import {
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
} from '../../../common/dto/responses';

import { SearchReadManyQueryDTO } from './request.dto';
import { UserIntegrationContentResult } from '../../user-integration-content/dto/response.dto';
import { SearchDebugInfo } from '../search.service';
import { RagConfigResult } from '../../rag-config/dto/response.dto';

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

  @ApiProperty({
    type: String,
    description:
      'Id of the search_query row recorded for this search. Pass it to the rag/agent generation endpoints to link their output back to this search.',
  })
  public searchQueryId: string;

  // Only present when the request had debug=true - see
  // SearchReadManyInput.debug in search.service.ts.
  @ApiPropertyOptional({
    type: Object,
    description:
      'Present only when debug=true was passed. The raw, unfiltered query sent to each engine/vector index, plus a summary of what actually ran and how results were merged',
  })
  public debug?: SearchDebugInfo;
}

export class SearchRagResult {
  @ApiProperty({
    type: String,
    description:
      'The summary text - empty when the summary was skipped (0 results) or the provider call failed',
  })
  public summary: string;

  @ApiProperty({
    type: String,
    description:
      'Human-readable outcome: "processed from N results", "failed from N results" or "skipped from 0 results"',
    example: 'processed from 12 results',
  })
  public status: string;

  @ApiProperty({
    type: RagConfigResult,
    description: 'The RAG config that wrote the summary, credentials removed',
  })
  public ragConfig: RagConfigResult;
}

export class SearchRagResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'search.rag';
  }

  @ApiProperty({ type: SearchRagResult })
  public result: SearchRagResult;
}
