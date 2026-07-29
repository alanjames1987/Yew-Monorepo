import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';

import { ApiOkResponse, ApiQuery, ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import { BaseRequest } from '../../common/dto/requests';

import { SearchService } from './search.service';
import { SearchQueryService } from './search-query.service';

import { SearchReadManyQueryDTO } from './dto/request.dto';
import { SearchReadManyResponseDTO } from './dto/response.dto';

@ApiTags('Search')
@Controller({
  version: '1',
  path: 'search',
})
export class SearchController {
  constructor(
    private readonly searchService: SearchService,
    private readonly searchQueryService: SearchQueryService,
  ) {}

  @Get()
  @UseGuards(AuthorizationGuard)
  @ApiQuery({ type: SearchReadManyQueryDTO })
  @ApiOkResponse({ type: SearchReadManyResponseDTO })
  async search(
    @Req() req: BaseRequest,
    @Query() query: SearchReadManyQueryDTO,
  ): Promise<SearchReadManyResponseDTO> {
    // Record the search query for analytics
    await this.searchQueryService.createOne({
      userId: req.user.id,
      query: {
        q: query.q,
        createdAtFrom: query.createdAtFrom,
        createdAtTo: query.createdAtTo,
        inUserIntegrationIds: query.inUserIntegrationIds,
        ninUserIntegrationIds: query.ninUserIntegrationIds,
        inEngines: query.inEngines,
        ninEngines: query.ninEngines,
        embeddingConfigIds: query.embeddingConfigIds,
        skip: query.skip,
        limit: query.limit,
        debug: query.debug,
      },
    });

    const { total, results, debug } = await this.searchService.search(
      req.user.id,
      {
        q: query.q,
        createdAtFrom: query.createdAtFrom,
        createdAtTo: query.createdAtTo,
        inUserIntegrationIds: query.inUserIntegrationIds,
        ninUserIntegrationIds: query.ninUserIntegrationIds,
        inEngines: query.inEngines,
        ninEngines: query.ninEngines,
        embeddingConfigIds: query.embeddingConfigIds,
        skip: query.skip,
        limit: query.limit,
        debug: query.debug,
      },
    );

    return new SearchReadManyResponseDTO({
      query: query,
      pagination: { total },
      results: results,
      debug,
    });
  }
}
