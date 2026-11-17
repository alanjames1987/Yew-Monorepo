import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';

import { ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import { BaseRequest } from '../../common/dto/requests';

import { SearchQueryService } from './search-query.service';

import {
  SearchQueryReadManyQueryDTO,
  SearchQueryReadManyResponseDTO,
} from './dto/search-query.dto';

// Read-only history of the caller's past search queries, newest first.
// Recording happens inline on GET /search (see SearchController); this is
// just the list side for the "previous queries" page.
@ApiTags('Search Query')
@UseGuards(AuthorizationGuard)
@Controller({
  version: '1',
  path: 'search-query',
})
export class SearchQueryController {
  constructor(private readonly searchQueryService: SearchQueryService) {}

  @Get()
  @ApiOkResponse({ type: SearchQueryReadManyResponseDTO })
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: SearchQueryReadManyQueryDTO,
  ): Promise<SearchQueryReadManyResponseDTO> {
    const { total, results } = await this.searchQueryService.readMany({
      userId: req.user.id,
      skip: query.skip,
      limit: query.limit,
      inSources: query.inSources,
      ninSources: query.ninSources,
    });

    return new SearchQueryReadManyResponseDTO({
      query,
      pagination: { total },
      results: results.map((entity) => ({
        id: entity.id,
        query: entity.query,
        source: entity.source,
        createdAt: entity.createdAt,
      })),
    });
  }
}
